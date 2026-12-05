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
const { sourceReceipts } = await import('./source-receipts.ts');
const { createModel, found, sample, tabs } = await import('./model.ts');
const { plainOutcome, withoutSetup } = await import('./run-copy.ts');
const { SNIPPET, searchOrder, shownDetail, snippet } = await import('./search.ts');
const { draftAnswers, draftAsk, draftReadHref } = await import('./outreach-deck.ts');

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
// The evidence the agent saves with a handle a profile lookup tied to one person (apps/agent/lib/x-discovery.ts):
// who was asked about, by which LinkedIn address and name, the one handle answered, and the answer.
const maeTied = { kind: 'lookup', person: 'mae', linkedinUrl: 'https://www.linkedin.com/in/mae', name: 'Mae Jemison', handle: 'maej', match: { status: 'found', candidates: 1, anchor: 'linkedin_url', linkedin: 'match', name: 'full', flags: [] as string[] } };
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
  searches: [
    // A role search, for two roles.
    { at: '2026-12-07T10:00:30.000Z', question: 'Who evaluates developer tooling?', roles: ['Developer Productivity', 'Platform Engineering'], found: 2, newPeople: 2 },
    // Searches of profiles by responsibility: they ask for no roles, and keep the sentence searched.
    { at: '2026-12-07T10:00:40.000Z', question: 'Who looks after the build tooling?', roles: [], limit: 8, found: 1, newPeople: 0, semantic: { query: 'maintains the build system and the CI pipeline', keys: ['annie'], leads: [{ rank: 1, name: 'Annie Easley' }, { rank: 2, name: 'Someone Else' }, { rank: 3, name: 'A Third' }] } },
    { at: '2026-12-07T10:00:50.000Z', question: 'Who runs migrations?', roles: [], limit: 8, found: 0, newPeople: 0, missReason: 'no profile returned is confirmed at the company', semantic: { query: 'plans and runs large code migrations', keys: [], leads: [{ rank: 1, name: 'Someone Else' }] } },
    { at: '2026-12-07T10:00:55.000Z', question: 'Who runs migrations?', roles: [], limit: 8, found: 0, newPeople: 0, error: 'exa_search did not return a result: the provider is paused.', semantic: { query: 'leads the modernisation of legacy services', keys: [] } },
  ],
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
// The model of a record with one thing about it changed, read today or on the day given.
const changed = (from: any, change: (account: any) => void, now?: number) => {
  const account = structuredClone(from);
  change(account);
  return createModel(fromLive(account, now));
};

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
  // Only a value the provider validated is called verified. That is all a field says about its value:
  // nothing is written under one, found or not. A value that was not validated is not called verified.
  assert.deepEqual(m.contactNote('mae', 'email'), { verified: true });
  assert.deepEqual(m.contactNote('mae', 'phone'), { verified: false });
  assert.deepEqual(m.contactNote('annie', 'email'), { verified: false });
  assert.deepEqual(m.contactNote('annie', 'phone'), { verified: false });
  // What the lookup said about a number stays in the record and is not drawn under it.
  const unowned = changed(record, (a) => Object.assign(a.people.mae.phone, { detail: 'Ownership of the number is not verified.' }));
  assert.deepEqual([unowned.people.mae.phone, unowned.contactNote('mae', 'phone'), unowned.people.mae.contact], ['(0113) 496 0000', { verified: false }, { email: { verified: true }, phone: { verified: false } }]);
  // Portraits are the ones saved for this account, served from its own address. No portrait shows initials.
  assert.equal(m.portrait('mae'), base + '/photo/mae?v=20261207100300');
  assert.equal(m.portrait('annie'), null);
  // A role with a cited source gets the dark pill, and a person with no role on record gets none.
  assert.deepEqual([m.people.mae.role, m.people.mae.roleTone, m.people.annie.role], ['Champion', 'dark', '']);
  // A profile is the live page it names. No source is saved as a snapshot, so none opens in the inspector.
  assert.deepEqual(m.people.mae.links, [{ kind: 'linkedin', label: 'LinkedIn', url: 'https://www.linkedin.com/in/mae' }]);
  assert.deepEqual([m.people.mae.profiles, m.people.annie.links], [[], []]);
  // A person the account holds a verified X handle for gets that profile beside their LinkedIn one, as a
  // link of its own and as the handle the posts are read under. The handle a lookup tied to them by the
  // LinkedIn address the account holds stands, and so does one a page of the company's own site ties.
  const holding = (evidence: object, handle = '@maej', also: (account: any) => void = () => {}) =>
    changed(record, (account) => {
      account.x = { handles: [{ handle, owner: 'person', person: 'Mae Jemison', evidence, verifiedAt: '2026-12-07T10:04:00.000Z', runId: 'run-2' }], searches: [] };
      also(account);
    });
  const shown = [{ kind: 'linkedin', label: 'LinkedIn', url: 'https://www.linkedin.com/in/mae' }, { kind: 'x', label: 'X', url: 'https://x.com/maej' }];
  const hidden = [{ kind: 'linkedin', label: 'LinkedIn', url: 'https://www.linkedin.com/in/mae' }];
  for (const held of [holding(maeTied, 'maej'), holding({ kind: 'page', url: 'https://northwind.example/team', tie: 'card', shown: 'Mae Jemison → x.com/maej' })]) assert.deepEqual([held.people.mae.links, held.people.mae.handle], [shown, '@maej']);
  // A handle held only on a provider's profile is a candidate, and is shown to nobody.
  const candidate = holding({ kind: 'profile', provider: 'Crustdata, through Deepline', person: 'mae' });
  assert.deepEqual([candidate.people.mae.links, candidate.people.mae.handle], [hidden, undefined]);
  // So is one a lookup tied to her when the tie is not all on the record: as an earlier build saved it,
  // with a caution in the answer, for another handle, or withdrawn by a later answer. The page reads it
  // by the agent's rule, and shows nobody a handle the agent would not search.
  for (const evidence of [{ kind: 'lookup', person: 'mae', linkedinUrl: 'https://www.linkedin.com/in/mae' }, { ...maeTied, match: { ...maeTied.match, flags: ['name_partial'] } }, { ...maeTied, match: { ...maeTied.match, flags: undefined } }, { ...maeTied, handle: 'somebody_else' }, { ...maeTied, withdrawn: { at: '2026-12-08T10:00:00.000Z', runId: 'run-3', why: 'answer_changed' } }]) {
    const lapsed = holding(evidence, 'maej');
    assert.deepEqual([lapsed.people.mae.links, lapsed.people.mae.handle], [hidden, undefined], JSON.stringify(evidence));
  }
  // And one whose tie was to the person as the record no longer has her: under another name, or with
  // another LinkedIn address. Nothing is rewritten for it, so the handle is hers again when they agree.
  const renamed = holding(maeTied, 'maej', (account) => void (account.people.mae.name = 'Mae Carol Jemison'));
  const moved = holding(maeTied, 'maej', (account) => void (account.people.mae.linkedinUrl = 'https://www.linkedin.com/in/mae-2'));
  assert.deepEqual([renamed.people.mae.handle, moved.people.mae.handle, moved.people.mae.links], [undefined, undefined, [{ kind: 'linkedin', label: 'LinkedIn', url: 'https://www.linkedin.com/in/mae-2' }]]);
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
  // A role search lists the roles it asked for. A search by responsibility lists the sentence it searched,
  // never an empty cell, and counts the profiles confirmed at the company out of those returned.
  assert.deepEqual(log.searches.map((search: any) => [search.question, search.roles, search.result]), [
    ['Who evaluates developer tooling?', 'Developer Productivity · Platform Engineering', '2 matched, 2 new'],
    ['Who looks after the build tooling?', '“maintains the build system and the CI pipeline”', '1 of 3 profiles confirmed at the company'],
    ['Who runs migrations?', '“plans and runs large code migrations”', 'No current match (no profile returned is confirmed at the company)'],
    ['Who runs migrations?', '“leads the modernisation of legacy services”', 'Failed: exa_search did not return a result: the provider is paused.'],
  ]);
  // Two searches may answer one question, so a row is keyed by what it searched as well.
  assert.equal(new Set(log.searches.map((search: any) => search.key)).size, 4);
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

test('while research runs, only a contact lookup that is out is busy, and the page knows to keep reading', () => {
  const running = structuredClone(record);
  running.run = { ...running.run, status: 'running', finishedAt: undefined, updatedAt: new Date().toISOString() };
  const live = createModel(fromLive(running));
  // The run is open and the page keeps reading. A field nothing has started yet is waiting: it is counted
  // as still to settle, and it is not work in progress.
  assert.deepEqual([live.live?.active, live.live?.reading, live.live?.run.busy], [true, true, true]);
  assert.equal(live.runFor('run-2').status.label, 'Running');
  assert.equal(live.people.annie.phone, 'Pending lookup');
  assert.deepEqual([live.pendingLookups(), live.activeLookups(), live.contactBusy()], [[['annie', ['Phone']]], [], false]);
  // The run starts that lookup. The one field is being looked up, and the contact meter is busy with it.
  const out = structuredClone(running);
  out.run.tried = ['annie:phone'];
  const busy = createModel(fromLive(out));
  assert.equal(busy.people.annie.phone, 'Looking up');
  assert.ok(!found(busy.people.annie.phone));
  assert.deepEqual([busy.pendingLookups(), busy.activeLookups(), busy.contactBusy()], [[['annie', ['Phone']]], [['annie', ['Phone']]], true]);
  assert.deepEqual(busy.contactNote('annie', 'phone'), { verified: false });
  // Its answer is saved. The field shows how the lookup ended and nothing is busy, though the run goes on.
  const answered = structuredClone(out);
  answered.people.annie.phone = { status: 'missing', detail: 'No phone number found.', checkedAt: '2026-12-07T10:03:00.000Z' };
  const after = createModel(fromLive(answered));
  assert.deepEqual([after.people.annie.phone, after.pendingLookups(), after.contactBusy(), after.live?.run.busy], ['Not found', [], false, true]);
  // A refresh looks up again a field an earlier run settled: it is busy while that lookup is out. A value
  // already found stays on the page while it is checked again.
  const again = structuredClone(running);
  again.people.annie.email = { status: 'missing', detail: 'no_provider_candidates', checkedAt: '2026-12-01T09:00:30.000Z' };
  again.run.tried = ['annie:email', 'mae:email'];
  const retried = createModel(fromLive(again));
  assert.deepEqual([retried.people.annie.email, retried.contactNote('annie', 'email'), retried.people.mae.email], ['Looking up', { verified: false }, 'mae@northwind.example']);
  assert.deepEqual(retried.activeLookups(), [['annie', ['Email']]]);
  // Settled, nothing is pending or busy, whatever share of the fields was found. That holds for a record
  // whose run ended with lookups it had started still listed.
  assert.deepEqual([m.contactFields().filter(found).length, m.pendingLookups(), m.activeLookups(), m.contactBusy()], [2, [], [], false]);
  const ended = structuredClone(out);
  ended.run = { ...ended.run, status: 'completed', finishedAt: '2026-12-07T10:05:00.000Z' };
  const closed = createModel(fromLive(ended));
  assert.deepEqual([closed.people.annie.phone, closed.pendingLookups(), closed.contactBusy()], ['Not looked up', [], false]);
  // An account with nobody published yet says so in its own words.
  const empty = createModel(fromLive({ ...structuredClone(running), people: {}, recommendation: undefined, coverage: [] }));
  assert.deepEqual([Object.keys(empty.people), empty.contactFields(), empty.account.emptyPeople], [[], [], 'Finding people.']);
});

test('a section nothing collects is empty and says so, and nothing is borrowed from the sample', () => {
  // Intent, agentic tools and posts are not collected for a researched account. Each holds nothing.
  for (const set of [m.signals, m.toolsUsed, m.workflows, m.vendors, m.evidence]) assert.deepEqual(set, {});
  assert.deepEqual([m.posts, m.heldPosts, m.categories, m.intentKeys(), m.confirmedTools(), m.unverifiedTools()], [[], [], [], [], [], []]);
  assert.deepEqual(m.toolResults(''), { cards: [], loose: [], vendorMatches: [] });
  assert.equal(m.topKey(), undefined);
  // Each says so in the same few words, under a heading that already names the section. A section that
  // is collected has no such note.
  for (const name of ['intent', 'tools', 'posts']) assert.equal(m.unsupported(name), 'Not collected yet.');
  for (const name of ['people', 'org', 'activity', '']) assert.equal(m.unsupported(name), undefined);
  // The filter that reads posts is not offered where there are none to read.
  assert.deepEqual(Object.keys(m.filters.people), ['buying', 'gaps', 'missing']);
  // No record of the sample's opens under this account: not its tools, its people, its signals or its replay.
  for (const [name, set] of [['tools', sample.toolsUsed], ['tools', sample.workflows], ['tools', sample.vendors], ['intent', sample.signals], ['people', sample.people], ['activity', sample.runs]] as const)
    for (const key of Object.keys(set)) assert.equal(m.hasRecord(name, key), false, name + '/' + key);
  for (const key of sample.heldPosts) assert.equal(m.hasRecord('posts', key), false, key);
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

// ---------------------------------------------------------------- A run saved with an operator's diagnostics
// A record as an older run left it on a server that had no saved play named for the company profile: the
// step was skipped, and its detail is the agent's own message to whoever runs the server, word for word
// (playRef in apps/agent/lib/deepline.ts). The setting has since been put right. The record has not changed.
const PROFILE_UNSET = 'This server runs saved Deepline plays only and does not upload play code. Set COMPANY_PROFILE_PLAY to the name of the saved play for company-profile.play.ts.';
const PEOPLE_UNSET = 'This server runs saved Deepline plays only and does not upload play code. Set COMPANY_PEOPLE_PLAY to the name of the saved play for company-people.play.ts.';
const KEY_UNSET = 'Deepline is not configured on this server: DEEPLINE_API_KEY is not set.';
const OPERATOR_WORDS = /\b[A-Z][A-Z0-9]*_(?:PLAY|API_KEY|TOKEN)\b|\.play\.ts|saved Deepline plays|play code|This server|on this server/;
const profileStep = { at: '2026-12-07T10:00:08.000Z', label: 'Read what Northwind Robotics does', status: 'skipped', detail: PROFILE_UNSET, source: 'PredictLeads company record' };

test('a saved run says what was unavailable in that run, never the setting an operator was told to change', () => {
  const legacy: any = structuredClone(record);
  legacy.run.steps.push(profileStep);
  const asSaved = structuredClone(legacy);
  const shown = createModel(fromLive(legacy));
  // On Activity the lookup keeps its row, its source and its status, so it still reads as one that did
  // not run. Its result is the outcome in that run.
  const row = shown.account.runLog.lookups.find((step: any) => step.label === profileStep.label);
  assert.deepEqual([row.status, row.source, row.result], ['skipped', 'PredictLeads company record', 'Company profile unavailable in this run.']);
  assert.equal(shown.account.runLog.lookups.length, 3);
  // The run's own record, which the inspector opens, lists the same step in the same words.
  assert.deepEqual(shown.runFor('run-2').steps, ['Resolve the company: Northwind Robotics', 'Phone for Mae Jemison: no provider candidates', 'Read what Northwind Robotics does: Company profile unavailable in this run.']);
  // Nothing says how the server is set up, then or now: no setting, no play file, and no present tense
  // that would read as the lookup still being down after the setting was fixed.
  assert.doesNotMatch(row.result, /\b(is|are|isn’t|aren’t|not set|set up|configured|still|currently|now|must|needs?)\b/i);
  assert.doesNotMatch(JSON.stringify([fromLive(legacy), shown.searchIndex()]), OPERATOR_WORDS);
  // The record keeps the agent's diagnostic exactly as it was saved.
  assert.deepEqual(legacy, asSaved);
  assert.equal(legacy.run.steps.at(-1).detail, PROFILE_UNSET);
  // A lookup that ran is not touched: its saved words are its result, whatever they contain, and an
  // ordinary miss or failure reads as it always did.
  assert.deepEqual(shown.account.runLog.lookups.slice(0, 2).map((step: any) => [step.status, step.result]), [['done', 'Northwind Robotics'], ['failed', 'No provider candidates']]);
  const ran = changed(record, (a) => a.run.steps.push({ at: '2026-12-07T10:02:00.000Z', label: 'Read northwind/platform on GitHub', status: 'done', detail: 'Read CODE_OF_CONDUCT.md and 3 other files', source: 'GitHub' }));
  assert.equal(ran.account.runLog.lookups.at(-1).result, 'Read CODE_OF_CONDUCT.md and 3 other files');
});

test('the same holds wherever a saved failure is drawn: the run, earlier runs, searches, the chart and the company check', () => {
  const saved: any = structuredClone(record);
  Object.assign(saved.run, { status: 'failed', error: KEY_UNSET });
  saved.history[1].error = KEY_UNSET;
  saved.run.steps.push(
    profileStep,
    // A recheck that could not run, with what the agent did about it. What it did stays.
    { at: '2026-12-07T10:00:09.000Z', label: 'Resolve the company for northwind.example', status: 'failed', detail: KEY_UNSET + ' The company facts already on the page were kept.', source: 'Deepline company-to-info' },
    // A provider's own limit, followed by advice to the operator. The limit is the outcome and stays.
    { at: '2026-12-07T10:00:10.000Z', label: 'Read northwind/platform on GitHub', status: 'failed', detail: 'GitHub’s request limit is used up for now. This server sends unsigned requests. Setting GITHUB_TOKEN raises the limit.', source: 'GitHub' },
  );
  saved.searches.push({ at: '2026-12-07T10:00:58.000Z', question: 'Who owns the build?', roles: ['Platform Engineering'], found: 0, newPeople: 0, error: PEOPLE_UNSET });
  saved.orgChart = { status: 'unavailable', provider: 'deepline', source: 'Deepline people index', detail: PEOPLE_UNSET, rows: [], reportingLines: [] };
  saved.identity.detail = `The latest recheck did not confirm this company (${KEY_UNSET.replace(/\.$/, '')}). The facts shown are from the lookup on 2026-12-01.`;
  saved.stopReason = 'The company description could not be read because COMPANY_PROFILE_PLAY is not set. Two roles were covered.';
  const asSaved = structuredClone(saved);
  const data = fromLive(saved);
  const shown = createModel(data);
  // The failed run and the earlier one still read as failed, with the outcome in place of the setting.
  assert.deepEqual([shown.runFor('run-2').status.label, shown.runFor('run-2').summary], ['Failed', 'Research unavailable in this run.']);
  assert.deepEqual([shown.runFor('run-1').status.label, shown.runFor('run-1').summary], ['Failed', 'Research unavailable in this run.']);
  assert.deepEqual(shown.account.runLog.notice, { warn: true, title: 'Research failed.', text: 'Research unavailable in this run.' });
  assert.deepEqual(shown.account.runLog.lookups.slice(2).map((step: any) => [step.status, step.result]), [
    ['skipped', 'Company profile unavailable in this run.'],
    ['failed', 'Lookup unavailable in this run. The company facts already on the page were kept.'],
    ['failed', 'GitHub’s request limit is used up for now.'],
  ]);
  assert.equal(shown.account.runLog.searches.at(-1).result, 'Failed: People list unavailable in this run.');
  // Outside a run's own list, the words name the run they are about.
  assert.equal(shown.account.org.blank, 'People list unavailable in the latest run.');
  assert.deepEqual(shown.account.enrichment.at(-1), ['Company check', 'Company lookup unavailable in the latest run. The facts shown are from the lookup on 2026-12-01.']);
  // What the research wrote about its own run drops the sentence that passes the diagnostic on.
  assert.equal(shown.account.runLog.notes.stop, 'Two roles were covered.');
  assert.doesNotMatch(JSON.stringify([data, shown.searchIndex()]), OPERATOR_WORDS);
  assert.deepEqual(saved, asSaved);

  // The rule itself. Words a rep can read pass through unchanged, and nothing is made up for no words.
  for (const plain of ['Deepline is not signed in.', 'no_provider_candidates', 'exa_search did not return a result: the provider is paused.', 'The run stopped before this lookup ran.', 'Reading the people of a company is turned off for this server.'])
    assert.equal(plainOutcome(plain), plain);
  assert.deepEqual([plainOutcome(undefined), plainOutcome(''), withoutSetup(undefined)], ['', '', '']);
  assert.equal(plainOutcome('The Org is not set up on this server: THE_ORG_API_KEY is not set.'), 'Reporting lines unavailable in this run.');
  assert.equal(plainOutcome('The Deepline CLI was not packaged with this server.', 'Search'), 'Search unavailable in this run.');
  assert.equal(withoutSetup('Six people were published. Two phones were found.'), 'Six people were published. Two phones were found.');
});

test('research that names a CLI or a public identifier is not mistaken for an operator’s diagnostic', () => {
  // What the research found is full of the words a diagnostic uses: a team evaluates a CLI, a source names
  // a token or a path. Only the agent's own settings, its own diagnostics and its instructions to whoever
  // runs the server are left out. Each of these is a rep's research and is shown whole, in a run's
  // summary and as the outcome of a step.
  const research = [
    'The team is evaluating the Claude Code CLI.',
    'The engineering blog describes moving CI_JOB_TOKEN permissions into a dedicated runner.',
    'They set GITHUB_TOKEN permissions to read-only in every workflow.',
    'Setting CI_JOB_TOKEN scopes per project was the hard part of the migration.',
    'The apps/agent package in their monorepo holds the coding-agent configuration.',
    'This server-side rendering migration is owned by the platform group.',
    'Their saved plays and the play code for it are in a public repository.',
    'NODE_ENV is not set in the published Dockerfile.',
  ];
  for (const sentence of research) {
    assert.equal(withoutSetup(sentence), sentence);
    assert.equal(plainOutcome(sentence), sentence);
  }
  assert.equal(withoutSetup(research.join(' ')), research.join(' '));
  // On the page: a summary and a stop reason of research like this are drawn as written, and so is a
  // failed step whose saved words are about the company and not about the server.
  const shown = changed(record, (a) => {
    a.run.summary = research.slice(0, 2).join(' ');
    a.stopReason = research[1];
    a.run.steps.push({ at: '2026-12-07T10:02:00.000Z', label: 'Read northwind.example/engineering/ci', status: 'failed', detail: research[1], source: 'northwind.example' });
  });
  assert.equal(shown.runFor('run-2').summary, research.slice(0, 2).join(' '));
  assert.equal(shown.account.runLog.notes.stop, research[1]);
  assert.equal(shown.account.runLog.lookups.at(-1).result, research[1]);
  // Beside research, a diagnostic is still left out, and only it. That holds for one about the agent's
  // own CLI and for an instruction naming a public identifier, which is told by its wording.
  assert.equal(withoutSetup(`${research[0]} The company description could not be read because COMPANY_PROFILE_PLAY is not set. ${research[1]}`), research.slice(0, 2).join(' '));
  assert.equal(withoutSetup(`${research[0]} The Deepline CLI is not installed or not on PATH. Install it and sign in, or set DEEPLINE_BIN.`), research[0]);
  assert.equal(plainOutcome('GitHub’s request limit is used up for now. This server sends unsigned requests. Setting GITHUB_TOKEN raises the limit.'), 'GitHub’s request limit is used up for now.');
  assert.equal(plainOutcome('The Org refused this server’s key (401). Check THE_ORG_API_KEY.'), 'The Org refused this server’s key (401).');
  assert.equal(plainOutcome('company-to-info did not return a result: the CLI exited with code 1 and said nothing more.'), 'Lookup unavailable in this run.');
  for (const diagnostic of [PROFILE_UNSET, PEOPLE_UNSET, KEY_UNSET]) assert.equal(withoutSetup(diagnostic), '');
});

// ---------------------------------------------------------------- Signals, agentic tools and the recommendation
// The same record once a run has researched public sources for it, in the shape the agent saves
// (apps/agent/lib/store.ts): findings with their sources, tools by team, and the recommended outreach.
const cited = (url: string, publisher: string, passage: string, over: object = {}) => ({
  url,
  canonical: url.replace(/^https:\/\/(www\.)?/, ''),
  publisher,
  passage,
  relation: 'company_engineering',
  supports: 'The platform group is retiring its Java 8 services.',
  readAt: '2026-12-07T10:02:00.000Z',
  ...over,
});
const blog = cited('https://northwind.example/engineering/java-8', 'northwind.example', 'We are retiring every Java 8 service by June 30.', { title: 'Retiring Java 8', date: '2026-04-02' });
const xPost = cited('https://x.com/maej/status/18', 'X', 'The last twelve services are the hard ones.', { relation: 'employee_statement', date: '2026-06-05', author: { name: 'Mae Jemison', key: 'mae' }, supports: 'Mae Jemison says the last services are the hard ones.' });
const talk = cited('https://conf.example.org/talks/42', 'conf.example.org', 'Our review queue tripled this year.', { relation: 'employee_statement', date: '2026', author: { name: 'Mary Jackson', role: 'Staff Engineer' }, supports: 'A staff engineer says the review queue tripled.' });
const repoFile = cited('https://github.com/northwind/platform/blob/HEAD/AGENTS.md', 'GitHub', 'Agents read this file on every task.', { relation: 'own_repository', supports: 'The platform repository is set up for coding agents.' });
const vendorPage = cited('https://vendor.example.dev/customers/northwind', 'vendor.example.dev', 'Northwind rolled it out to every engineer.', { relation: 'vendor_claim', date: '2026-03', supports: 'The vendor names Northwind as a customer.' });
const stamp = { recordedAt: '2026-12-07T10:03:00.000Z', confirmedAt: '2026-12-07T10:03:00.000Z', runId: 'run-2' };
const earlier = { recordedAt: '2026-12-01T09:00:30.000Z', confirmedAt: '2026-12-01T09:00:30.000Z', runId: 'run-1' };
const researched = (change: (account: any) => void = () => {}, now?: number) =>
  changed(record, (account) => {
    account.signals = {
      status: 'available',
      runId: 'run-2',
      startedAt: '2026-12-07T10:00:10.000Z',
      finishedAt: '2026-12-07T10:04:50.000Z',
      top: 'java-8',
      findings: [
        { id: 'queue', title: 'Review queue tripled this year', summary: 'A staff engineer says the review queue tripled.', kind: 'Workload', strength: 'moderate', people: [{ name: 'Mary Jackson' }], team: 'Platform', sources: [talk], ...stamp },
        { id: 'java-8', title: 'Platform is retiring its Java 8 services by June 30', summary: 'Every Java 8 service has a retirement date of June 30.', unknown: 'How many services are left.', kind: 'Deadline', strength: 'strong', date: '2026-06-30', people: [{ name: 'Mae Jemison', key: 'mae' }], team: 'Platform', sources: [blog, xPost], ...stamp },
        { id: 'agents', title: 'The platform repository is set up for coding agents', summary: 'The repository carries instructions that coding agents read.', kind: 'Tooling', strength: 'weak', people: [], sources: [repoFile], ...earlier },
      ],
      tools: [
        { id: 'cursor-like--company-wide', name: 'Editor agent', category: 'Coding agent', team: 'Company-wide', adoption: 'reported', use: 'A vendor page says every engineer has it.', people: [], questions: [], sources: [vendorPage], ...stamp },
        { id: 'cloud-agent--platform', name: 'Cloud agent trial', vendor: 'A vendor', category: 'Cloud agent', team: 'Platform', adoption: 'pilot', use: 'A six-week trial on dependency upgrades.', people: [{ name: 'Mae Jemison', key: 'mae' }], questions: ['Who decides after the trial?'], sources: [xPost], ...stamp },
        { id: 'cloud-agent--not-stated', name: 'Cloud agent trial', category: 'Cloud agent', team: 'Not stated', adoption: 'in_use', use: 'The platform repository carries agent instructions.', people: [], questions: [], sources: [repoFile], ...earlier },
      ],
    };
    account.outreach = { person: 'mae', message: 'Mae leads engineering and wrote that the last twelve services are the hard ones. Ask how they are staffed.', whyNow: 'The retirement date is June 30.', findings: ['java-8', 'gone'], at: '2026-12-07T10:04:55.000Z', runId: 'run-2' };
    change(account);
  }, now);

test('signals are listed strongest first and then by date, each with every source it rests on', () => {
  // Which signal leads is read on a day, from the dates the record holds. This record is read on 10 June
  // 2026, when the retirement its page sets for June 30 is still ahead.
  const JUNE = Date.UTC(2026, 5, 10);
  const s = researched(() => {}, JUNE);
  const key = (path: string) => Object.keys(s.evidence).find((k) => s.evidence[k].path === path)!;
  // The finding the research named leads. The rest follow by date, and one with no stated date comes last.
  assert.deepEqual(s.intentKeys(), ['java-8', 'queue', 'agents']);
  assert.equal(s.topKey(), 'java-8');
  // Left unnamed, the best supported of those that still stand leads.
  assert.deepEqual(researched((account) => void delete account.signals.top, JUNE).intentKeys(), ['java-8', 'queue', 'agents']);
  // The research can name another that stands: here the queue, once a source dates it to the month. A
  // signal no source dates to a month or a day does not lead, whoever names it. It is listed all the same.
  const queueDated = (account: any) => {
    account.signals.top = 'queue';
    account.signals.findings[0].sources = [{ ...talk, date: '2026-06' }];
  };
  assert.deepEqual(researched(queueDated, JUNE).intentKeys(), ['queue', 'java-8', 'agents']);
  assert.deepEqual(researched((account) => void (account.signals.top = 'agents'), JUNE).intentKeys(), ['java-8', 'queue', 'agents']);
  // A deadline shows when it falls due. A year alone is shown as the year, and a signal whose sources
  // state no date says so and is never given the day it was read.
  assert.deepEqual(s.intentKeys().map((k) => s.signalWhen(k)), ['Due 30 Jun', '2026', 'Undated']);
  assert.deepEqual([s.signals['java-8'].date, s.signals.queue.date, s.signals.agents.undated], ['30 Jun 2026', 'Jan 2026', true]);
  // Each signal says what the sources add up to and what they leave open.
  assert.deepEqual([s.signals['java-8'].kind, s.signals['java-8'].reading, s.signals['java-8'].gap], ['Deadline', 'Every Java 8 service has a retirement date of June 30.', 'How many services are left.']);
  // Who it is about: a person on the account opens their record. Anyone else, and a team, is named.
  assert.deepEqual([s.signals['java-8'].person, s.signals['java-8'].people, s.signals.queue.person, s.signals.queue.about, s.signals.agents.about], ['mae', ['mae'], undefined, 'Mary Jackson · Platform', undefined]);

  // One finding, several sources. Each is a record of its own: the page, its date, the passage, what the
  // passage supports, and who wrote it.
  assert.deepEqual(s.signals['java-8'].evidence, [key('northwind.example/engineering/java-8'), key('x.com/maej/status/18')]);
  const page = s.evidence[key('northwind.example/engineering/java-8')];
  assert.deepEqual(
    [page.source, page.label, page.url, page.date, page.dateText, page.type, page.quote, page.context, page.author, page.byline],
    ['northwind.example', 'Retiring Java 8', 'https://northwind.example/engineering/java-8', '2 Apr 2026', '2 Apr 2026', 'Engineering page', 'We are retiring every Java 8 service by June 30.', 'The platform group is retiring its Java 8 services.', undefined, undefined],
  );
  // The author of a source is their own record when they are on the account, and a name when they are not.
  const post = s.evidence[key('x.com/maej/status/18')];
  assert.deepEqual([post.author, post.byline, post.label, post.type, post.date], ['mae', undefined, 'Mae Jemison on X', 'Employee statement', '5 Jun 2026']);
  const said = s.evidence[key('conf.example.org/talks/42')];
  assert.deepEqual([said.author, said.byline, said.date, said.dateText, s.sourceWhen(key('conf.example.org/talks/42'))], [undefined, 'Mary Jackson, Staff Engineer', 'Jan 2026', '2026', '2026']);
  const file = s.evidence[key('github.com/northwind/platform/blob/HEAD/AGENTS.md')];
  assert.deepEqual([file.dateText, s.sourceWhen(key('github.com/northwind/platform/blob/HEAD/AGENTS.md')), file.type], ['Not stated', 'Undated', 'Repository']);
  assert.deepEqual(Object.keys(s.evidence).map((k) => s.sourceKind(k)).sort(), ['company', 'doc', 'doc', 'github', 'x']);
  // A source two records rest on is one record, opened from either.
  assert.equal(Object.keys(s.evidence).length, 5);
  assert.equal(s.toolsUsed['cloud-agent--platform'].evidence[0], key('x.com/maej/status/18'));
  // Only an https address is ever made a link.
  const unsafe = researched((account) => void (account.signals.findings[1].sources[0] = { ...blog, url: 'javascript:alert(1)' }));
  assert.deepEqual(Object.values(unsafe.evidence).map((source: any) => source.url).filter((url) => url && !url.startsWith('https://')), []);
  assert.equal(Object.values(unsafe.evidence).filter((source: any) => source.url === undefined).length, 1);

  // Signals are records of the Signals tab, in search, and on the run that recorded them.
  assert.equal(s.to('intent', 'java-8'), base + '/signals/java-8');
  assert.ok(s.hasRecord('signals', 'queue') && s.hasRecord('intent', 'agents') && !s.hasRecord('signals', 'gone'));
  assert.deepEqual(s.searchScopes.map(([scope]) => scope), ['signals', 'people', 'posts', 'tools', 'sources', 'org', 'facts']);
  assert.deepEqual(s.runFor('run-2').outputs, [['people', 'annie'], ['people', 'mae'], ['intent', 'queue'], ['intent', 'java-8'], ['tools', 'cursor-like--company-wide'], ['tools', 'cloud-agent--platform']]);
  for (const [name, record] of s.runFor('run-2').outputs) assert.ok(s.hasRecord(name, record), name + '/' + record);
  // Nothing is said to be uncollected once it is. Posts have no tab and no list of their own: a published
  // person's own post is read as a source of the finding or the tool that cites it. Mae's is a source of
  // the Java 8 signal, which is one of her signals, and an address that named the post opens it there.
  const post18 = key('x.com/maej/status/18');
  assert.deepEqual([s.unsupported('intent'), s.unsupported('tools'), s.unsupported('posts'), s.posts, s.heldPosts], [undefined, undefined, undefined, [post18], [post18]]);
  assert.deepEqual([s.postHome(post18), s.to('posts', post18), s.postSheetHref(post18)], [{ section: 'signals', key: 'java-8' }, `${base}/signals/java-8?evidence=${post18}`, `${base}?signal=java-8&evidence=${post18}`]);
  assert.deepEqual([s.personSignals('mae'), s.personSignals('annie'), s.relatedPosts('java-8')], [['java-8'], [], [post18]]);
  assert.deepEqual(s.tabs, tabs);
});

test('on a researched account a signal that rests on a post on X is in the one list, picked out by source and by type, and opens the post itself', () => {
  const JUNE = Date.UTC(2026, 5, 10);
  const s = researched(() => {}, JUNE);
  const at = (path: string) => Object.keys(s.evidence).find((k) => s.evidence[k].path === path)!;
  const [page, post, said, file] = [at('northwind.example/engineering/java-8'), at('x.com/maej/status/18'), at('conf.example.org/talks/42'), at('github.com/northwind/platform/blob/HEAD/AGENTS.md')];
  // One finding with two sources is one signal, listed under both places it rests on.
  assert.deepEqual(s.intentKeys().map((k) => [k, s.signalSources(k)]), [['java-8', ['company', 'x']], ['queue', ['doc']], ['agents', ['github']]]);
  assert.deepEqual(s.feedKeys(), ['java-8', 'queue', 'agents']);
  assert.deepEqual([s.feedKeys({ source: 'x' }), s.feedKeys({ source: 'github' }), s.feedKeys({ type: 'workload' }), s.feedKeys({ source: 'x', type: 'deadline' }), s.feedKeys({ source: 'x', type: 'tooling' })], [['java-8'], ['agents'], ['queue'], ['java-8'], []]);
  assert.deepEqual(s.feedOptions(), {
    sources: [
      { key: 'x', label: 'Posts on X', count: 1 },
      { key: 'github', label: 'GitHub', count: 1 },
      { key: 'company', label: 'Company pages', count: 1 },
      { key: 'doc', label: 'Other sources', count: 1 },
    ],
    types: [
      { key: 'deadline', label: 'Deadline', count: 1 },
      { key: 'workload', label: 'Workload', count: 1 },
      { key: 'tooling', label: 'Tooling', count: 1 },
    ],
    all: { sources: 3, types: 3 },
  });
  // In the whole list the row leads with the page the signal quotes and marks the post beside it. Narrowed
  // to posts on X it leads with the post, and its “Open source” is the post on X itself.
  assert.deepEqual([s.signalLead('java-8'), s.signalAlso('java-8'), s.signalLead('java-8', 'x'), s.signalAlso('java-8', 'x')], [page, [post], post, [page]]);
  assert.deepEqual(s.sourceOpen(s.signalLead('java-8', 'x'), '?evidence=' + post), { href: 'https://x.com/maej/status/18', external: true });
  assert.deepEqual([s.signalLead('queue'), s.signalAlso('queue'), s.signalLead('agents', 'github')], [said, [], file]);
  assert.equal(s.to('signals', null, s.feedKeep(s.feedFilter({ source: 'x', type: 'deadline' }))), base + '/signals?source=x&type=deadline');
  assert.deepEqual([s.feedFilter({ source: 'linkedin' }), s.feedFilter({ type: 'hiring' })], [{}, {}]);
  // The post is still only a source of what cites it: a tool that rests on it adds no signal.
  assert.ok(s.toolsUsed['cloud-agent--platform'].evidence.includes(post) && s.signalKeys().length === 3);

  // Publishing and ranking are untouched by any of this: the list narrowed is the list, in its order.
  for (const option of [...s.feedOptions().sources.map((entry) => ({ source: entry.key })), ...s.feedOptions().types.map((entry) => ({ type: entry.key }))]) {
    const narrowed = s.feedKeys(option);
    assert.deepEqual(narrowed, s.intentKeys().filter((k) => narrowed.includes(k)), JSON.stringify(option));
  }
  // A record no run researched signals for offers nothing to narrow.
  assert.deepEqual([m.feedKeys(), m.feedOptions()], [[], { sources: [], types: [], all: { sources: 0, types: 0 } }]);

  // Who a signal's draft is to: the person the record ties to it, where they are on the account. A signal
  // about a team, or about somebody the account does not hold, has no such person, and none is stood in
  // for them: not the person the account recommends, and not its first contact. The rep is offered the
  // people the account holds instead, the buying group in its order.
  assert.deepEqual([s.signals.queue.person, s.signals.agents.person, s.outreach()?.person], [undefined, undefined, 'mae']);
  assert.deepEqual(s.intentKeys().map((k) => s.signalRecipient(k)), ['mae', undefined, undefined]);
  assert.deepEqual([s.signalChoices('java-8'), s.signalChoices('queue'), s.signalChoices('agents')], [[], s.buyingGroup, s.buyingGroup]);
  assert.deepEqual([...s.buyingGroup].sort(), ['annie', 'mae']);
  const tied = researched((account) => void (account.signals.findings[0].people = [{ name: 'Annie Easley', key: 'annie' }]), JUNE);
  assert.deepEqual([tied.signals.queue.person, tied.signalRecipient('queue'), tied.signalChoices('queue'), tied.signalRecipient('java-8')], ['annie', 'annie', [], 'mae']);
  // With nobody published there is no one to offer, and that is all there is to say.
  const nobody = researched((account) => {
    delete account.outreach;
    for (const entry of Object.values<any>(account.people)) delete entry.publishedAt;
  }, JUNE);
  assert.deepEqual([nobody.buyingGroup, nobody.signalRecipient('queue'), nobody.signalChoices('queue')], [[], undefined, []]);
});

test('a signal’s row says when it rests on a post on X: “X post”, who wrote it and the post’s own words, as one signal whatever the number of posts', () => {
  const JUNE = Date.UTC(2026, 5, 10);
  const s = researched(() => {}, JUNE);
  const at = (model: any, path: string) => Object.keys(model.evidence).find((k) => model.evidence[k].path === path)!;
  // The Java 8 signal leads with the company's page and rests on Mae's post too. Its row says so, with
  // the post's own words, and the line opens the post on X itself. A signal with no post has no such line.
  assert.deepEqual(s.signalPost('java-8'), { key: at(s, 'x.com/maej/status/18'), count: 1, label: 'X post', by: 'Mae Jemison', excerpt: 'The last twelve services are the hard ones.' });
  assert.deepEqual([s.signalPost('queue'), s.signalPost('agents')], [undefined, undefined]);
  assert.deepEqual(s.sourceOpen(s.signalPost('java-8')!.key, '?evidence=x'), { href: 'https://x.com/maej/status/18', external: true });
  // The source a row names: a post on X opens the post itself, whether the row leads with it or not. Any
  // other source opens its own record over the list, as it did, and the row's “Open source” still opens
  // that source's page. A post saved without an address, as the sample's are, opens its own record.
  const [page, post] = [at(s, 'northwind.example/engineering/java-8'), at(s, 'x.com/maej/status/18')];
  assert.deepEqual([s.rowSource(post, '?evidence=' + post), s.rowSource(page, '?evidence=' + page)], [{ href: 'https://x.com/maej/status/18', external: true }, { href: '?evidence=' + page, external: false }]);
  assert.deepEqual(s.sourceOpen(page, '?evidence=' + page), { href: 'https://northwind.example/engineering/java-8', external: true });
  assert.deepEqual(s.rowSource(s.signalLead('java-8', 'x'), '?evidence=' + post), { href: 'https://x.com/maej/status/18', external: true });
  assert.deepEqual(sample.rowSource('dates', '?evidence=dates'), { href: '?evidence=dates', external: false });
  // The signal keeps its own type and its place: saying it rests on a post changes neither.
  assert.deepEqual([s.signals['java-8'].kind, s.intentKeys()], ['Deadline', ['java-8', 'queue', 'agents']]);

  // Four posts, by two people, are one finding and one line: the count, who wrote them, and the first
  // post's words. A writer the account does not hold is named as the post names them.
  const more = (id: number, passage: string, author: object) => cited('https://x.com/maej/status/' + id, 'X', passage, { relation: 'employee_statement', date: '2026-06-0' + (id - 12), author, supports: 'What the post says.' });
  const four = researched((account) => {
    account.signals.findings[1].sources = [xPost, more(19, 'We moved forty services this quarter.', { name: 'Mae Jemison', key: 'mae' }), more(20, 'Reviewing the last twelve took a month.', { name: 'Mary Jackson', role: 'Staff Engineer' }), more(21, 'The date is holding.', { name: 'Mae Jemison', key: 'mae' })];
  }, JUNE);
  assert.deepEqual([four.signalKeys().length, four.intentKeys(), four.signalSources('java-8')], [3, ['java-8', 'queue', 'agents'], ['x']]);
  assert.deepEqual(four.signalPost('java-8'), { key: at(four, 'x.com/maej/status/18'), count: 4, label: '4 X posts', by: 'Mae Jemison +1', excerpt: 'The last twelve services are the hard ones.' });
  assert.equal(four.signalLead('java-8'), at(four, 'x.com/maej/status/18'));
  assert.deepEqual(four.feedKeys({ source: 'x' }), ['java-8']);

  // A long post is quoted by its opening words, cut at a word and marked as cut, and only its first line.
  const LONG = 'The last twelve services are the hard ones because each of them still depends on a library nobody has touched since the team that wrote it moved on to other work.';
  const long = researched((account) => void (account.signals.findings[1].sources = [blog, { ...xPost, passage: LONG + '\nA second paragraph.' }]), JUNE);
  const quoted = long.signalPost('java-8')!.excerpt!;
  assert.ok(quoted.endsWith('…') && quoted.length <= 121 && LONG.startsWith(quoted.slice(0, -1)) && LONG[quoted.length - 1] === ' ', quoted);
  assert.doesNotMatch(quoted, /second paragraph/);
  // When the signal's title already says the post's words, the line names the post and does not repeat them.
  const same = researched((account) => void (account.signals.findings[1].title = 'Mae Jemison: the last twelve services are the hard ones'), JUNE);
  assert.deepEqual(same.signalPost('java-8'), { key: at(same, 'x.com/maej/status/18'), count: 1, label: 'X post', by: 'Mae Jemison' });
  // A source on X that is not a post, such as a profile, is not said to be one.
  const profile = researched((account) => void (account.signals.findings[1].sources = [blog, { ...xPost, url: 'https://x.com/maej', canonical: 'x.com/maej' }]), JUNE);
  assert.equal(profile.signalPost('java-8'), undefined);
});

test('“Open source” leads to the page a source was read from, a source saved without one opens its own record, and X is named once', () => {
  const s = researched();
  const at = (model: any, path: string) => Object.keys(model.evidence).find((k) => model.evidence[k].path === path)!;
  const [page, post] = [at(s, 'northwind.example/engineering/java-8'), at(s, 'x.com/maej/status/18')];
  // Where the button leads on the Signals tab when the source has only its record: the source layered on the signal.
  const record = (k: string) => s.to('intent', 'java-8', { evidence: k });
  // A post on X opens the post itself, in a new tab, and not the record of it in between.
  assert.deepEqual([s.sourceUrl(post), s.sourceOpen(post, record(post))], ['https://x.com/maej/status/18', { href: 'https://x.com/maej/status/18', external: true }]);
  // A signal that rests on several sources opens the first, the one its excerpt quotes. The other is
  // still its own record, with its own page.
  assert.deepEqual(s.signals['java-8'].evidence, [page, post]);
  assert.deepEqual(s.sourceOpen(s.signals['java-8'].evidence[0], record(page)), { href: 'https://northwind.example/engineering/java-8', external: true });

  // A record saved without an address that may be made a link has no page to open. The button leads to
  // the source's own record, and never to another source's page in its place or to an address made up
  // from the path.
  for (const url of ['javascript:alert(1)', 'http://northwind.example/engineering/java-8', '', undefined]) {
    const old = researched((account) => void (account.signals.findings[1].sources[0] = { ...blog, url }));
    const first = old.signals['java-8'].evidence[0];
    assert.deepEqual([old.evidence[first].path, old.sourceUrl(first), old.sourceOpen(first, record(first))], ['northwind.example/engineering/java-8', undefined, { href: record(first), external: false }], String(url));
    assert.equal(old.sourceUrl(old.signals['java-8'].evidence[1]), 'https://x.com/maej/status/18');
  }

  // X is named once on a Source row: its mark, and the account the post is on, which the post's own
  // address names. Every other source reads as its mark and its name.
  assert.deepEqual([s.sourceWhere(post), s.sourceHandle(post)], [{ icon: true, text: '@maej' }, '@maej']);
  assert.deepEqual([s.sourceWhere(page), s.sourceWhere(at(s, 'github.com/northwind/platform/blob/HEAD/AGENTS.md')), s.sourceHandle(page)], [{ icon: true, text: 'northwind.example' }, { icon: true, text: 'GitHub' }, undefined]);
  // An address that names no account gives none. The row is then the word alone, with no mark beside it,
  // unless the account holds a verified handle for the author.
  const unnamed = (account: any) => void (account.signals.findings[1].sources[1] = { ...xPost, url: 'https://x.com/i/status/18', canonical: 'x.com/i/status/18' });
  const bare = researched(unnamed);
  assert.deepEqual([bare.sourceWhere(at(bare, 'x.com/i/status/18')), bare.sourceUrl(at(bare, 'x.com/i/status/18'))], [{ icon: false, text: 'X' }, 'https://x.com/i/status/18']);
  const held = researched((account) => {
    unnamed(account);
    account.x = { handles: [{ handle: 'maej', owner: 'person', person: 'Mae Jemison', evidence: maeTied, verifiedAt: '2026-12-07T10:04:00.000Z', runId: 'run-2' }], searches: [] };
  });
  assert.deepEqual(held.sourceWhere(at(held, 'x.com/i/status/18')), { icon: true, text: '@maej' });
});

test('every source a signal cites opens its own page from the signal’s sheet, the second citation as the first, on the overview and on Signals', () => {
  // As seen live: one signal that rests on two posts by the same person from the same day. The second
  // could only be reached through its record.
  const second = cited('https://x.com/maej/status/19', 'X', 'Reviewing what the agent writes still takes us longer than writing it.', { relation: 'employee_statement', date: '2026-06-05', author: { name: 'Mae Jemison', key: 'mae' }, supports: 'Mae Jemison says review is the slow part.' });
  const twoPosts = (change: (account: any) => void = () => {}) =>
    researched((account) => {
      account.signals.findings[1].sources = [xPost, second];
      change(account);
    });
  const at = (model: any, path: string) => Object.keys(model.evidence).find((k) => model.evidence[k].path === path)!;
  // Where a source's row or card on the signal's sheet led before, and still leads for a source with no
  // page: the source layered on the signal on the overview, and the source layered on the signal on the
  // Signals tab. A post is a source like the rest, so it is layered the same way, also where an old
  // address still names it as a post.
  const records = (model: any, k: string): string[] => [model.sheetHref({ signal: 'java-8', evidence: k }), model.postSheetHref(k, { signal: 'java-8' }), model.to('intent', 'java-8', { evidence: k }), model.to('posts', k)];

  const s = twoPosts();
  const [one, two] = [at(s, 'x.com/maej/status/18'), at(s, 'x.com/maej/status/19')];
  // The second post is a source of the signal and the post its Related view lists.
  assert.deepEqual([s.signals['java-8'].evidence, s.relatedPosts('java-8')], [[one, two], [two]]);
  // Each opens its own post, whichever row or card it is opened from, and never the other's.
  for (const record of records(s, one)) assert.deepEqual(s.sourceOpen(one, record), { href: 'https://x.com/maej/status/18', external: true });
  for (const record of records(s, two)) assert.deepEqual(s.sourceOpen(two, record), { href: 'https://x.com/maej/status/19', external: true });

  // A second citation saved with no address that may be made a link opens where it did. The first still
  // opens its own page, and neither is given the other's.
  for (const url of ['', undefined, 'javascript:alert(1)']) {
    const old = twoPosts((account) => void (account.signals.findings[1].sources[1] = { ...second, url }));
    const [kept, saved] = [at(old, 'x.com/maej/status/18'), at(old, 'x.com/maej/status/19')];
    assert.deepEqual(old.relatedPosts('java-8'), [saved], String(url));
    for (const record of records(old, saved)) assert.deepEqual(old.sourceOpen(saved, record), { href: record, external: false }, String(url));
    for (const record of records(old, kept)) assert.deepEqual(old.sourceOpen(kept, record), { href: 'https://x.com/maej/status/18', external: true }, String(url));
  }
});

test('one person’s own use of a tool is drawn as theirs and never as a team’s, and what they posted is read only on the signal or the tool that rests on it', () => {
  const post = (id: string, date: string, passage: string, over: object = {}) =>
    cited(`https://x.com/maej/status/${id}`, 'X', passage, { relation: 'employee_statement', date, author: { name: 'Mae Jemison', key: 'mae' }, supports: 'What Mae Jemison says about her own work.', ...over });
  const remote = post('21', '2026-11-30', 'I run a coding agent on a remote box for my own side projects.');
  const trying = post('22', '2026-12-02', 'Trying a second terminal agent this week to compare the two.');
  const weighing = post('23', '2026-12-03', 'Thinking about how much of our build tooling we could move without being locked in.');
  const older = post('24', '2026-11-12', 'We shipped the new scheduler last week and it has held up.');
  const own = (account: any) => {
    account.signals.tools.push(
      { id: 'terminal-agent--personal-mae', name: 'Terminal agent', category: 'Coding agent', scope: 'personal', team: 'Not stated', adoption: 'in_use', use: 'Runs it on a remote machine for her own side projects.', people: [{ name: 'Mae Jemison', key: 'mae' }], questions: ['Does the platform team share it?'], sources: [remote], ...stamp },
      { id: 'second-agent--personal-mae', name: 'Second agent', category: 'Coding agent', scope: 'personal', team: 'Not stated', adoption: 'evaluating', use: 'Trying it for a week beside the first.', people: [{ name: 'Mae Jemison', key: 'mae' }], questions: [], sources: [trying], ...stamp },
      // The same tool at a team, from the repository: a record of its own beside her personal one.
      { id: 'terminal-agent--platform', name: 'Terminal agent', category: 'Coding agent', team: 'Platform', adoption: 'in_use', use: 'The platform repository is set up for it.', people: [], questions: [], sources: [repoFile], ...stamp },
    );
    // What an earlier run kept for a person's page, as a saved account still holds it: two posts of hers
    // that no finding and no tool cites, and one for somebody who is not published.
    const kept = (id: string, source: object, person = { name: 'Mae Jemison', key: 'mae' }) => ({ id, person, source, ...stamp });
    account.signals.posts = [kept('post-a', weighing), kept('post-b', older), kept('post-c', { ...older, url: 'https://x.com/dv/status/9', canonical: 'x.com/dv/status/9', author: { name: 'Dorothy Vaughan', key: 'dorothy' } }, { name: 'Dorothy Vaughan', key: 'dorothy' })];
  };
  const s = researched(own);
  const key = (path: string) => Object.keys(s.evidence).find((k) => s.evidence[k].path === path)!;

  // Her own use carries its own label, names her where a team would be named, and has no team.
  const mine = s.toolsUsed['terminal-agent--personal-mae'];
  assert.deepEqual([mine.signal, mine.summary, mine.location], ['Personal use', 'Mae Jemison · Runs it on a remote machine for her own side projects.', 'Mae Jemison']);
  assert.deepEqual(mine.details, [['Scope', 'One person’s own use'], ['Adoption', 'Personal use'], ['Used for', 'Runs it on a remote machine for her own side projects.'], ['Named', { person: 'mae' }]]);
  assert.deepEqual([s.toolsUsed['second-agent--personal-mae'].signal, s.toolsUsed['second-agent--personal-mae'].details[0]], ['Experimenting', ['Scope', 'One person’s own use']]);
  // The team's record of the same tool reads as a team's, as it always did.
  assert.deepEqual([s.toolsUsed['terminal-agent--platform'].signal, s.toolsUsed['terminal-agent--platform'].details[0]], ['In use', ['Team', 'Platform']]);
  // At the same level a team's record comes before one person's, so the tool's one tile opens the team's
  // and says the tool is in use at that team. Her own use is the second observation in its record.
  const order = s.confirmedTools().map(([k]) => k);
  assert.ok(order.indexOf('terminal-agent--platform') < order.indexOf('terminal-agent--personal-mae'));
  const terminal = s.overviewTools().find((tool) => tool.name === 'Terminal agent')!;
  assert.deepEqual([terminal.key, terminal.records, terminal.signal, terminal.where], ['terminal-agent--platform', ['terminal-agent--platform', 'terminal-agent--personal-mae'], 'In use', 'Platform']);
  assert.ok(!s.overviewTools().some((tool) => tool.key === 'terminal-agent--personal-mae'));
  assert.deepEqual([s.toolPlace('terminal-agent--platform'), s.toolPlace('terminal-agent--personal-mae'), s.toolPlace('second-agent--personal-mae')], ['Platform', 'Mae Jemison', undefined]);
  // A tool only she is trying is a tile for that one record, under the label for one person's trial and
  // with no team beside it. Searching the tab by her name finds both tools, each opening on her own record.
  const second = s.overviewTools().find((tool) => tool.name === 'Second agent')!;
  assert.deepEqual([second.key, second.records, second.signal, second.where], ['second-agent--personal-mae', ['second-agent--personal-mae'], 'Experimenting', undefined]);
  assert.deepEqual(s.toolResults('mae jemison').cards.map((card) => [card.name, card.findings.map((tool) => tool.key)]), [['Coding agent', ['terminal-agent--personal-mae', 'second-agent--personal-mae']]]);
  // No record of hers reads as “In use” or “Evaluating”, the words for a team.
  for (const id of ['terminal-agent--personal-mae', 'second-agent--personal-mae']) assert.ok(!['In use', 'Pilot', 'Evaluating'].includes(s.toolsUsed[id].signal), id);

  // Her posts a page shows: the ones her tools and the finding cite, each once, the latest first. Each is
  // read where it is cited. The one the finding rests on is on that signal, and one that names a tool
  // sits with that tool. There is no list of posts: nothing here is narrowed by author or by network.
  const [p18, p21, p22, p23, p24] = ['18', '21', '22', '23', '24'].map((id) => key('x.com/maej/status/' + id));
  assert.deepEqual(s.posts, [p22, p21, p18]);
  assert.ok(s.posts.every((k: string) => s.evidence[k].author === 'mae'));
  assert.deepEqual([s.postHome(p18), s.postHome(p21), s.postHome(p22)], [{ section: 'signals', key: 'java-8' }, { section: 'tools', key: 'terminal-agent--personal-mae' }, { section: 'tools', key: 'second-agent--personal-mae' }]);
  assert.deepEqual([s.to('posts', p18), s.to('posts', p21)], [`${base}/signals/java-8?evidence=${p18}`, `${base}/tools/terminal-agent--personal-mae?evidence=${p21}`]);
  assert.deepEqual(s.postTool(p21)![0], 'terminal-agent--personal-mae');
  assert.deepEqual([(s as any).matchPosts, (s as any).postAuthors, (s as any).overviewPosts, s.filters.posts], [undefined, undefined, undefined, undefined]);

  // The two posts an earlier run kept for her page are not signals for having been collected or kept.
  // No signal is made of them, no signal or tool lists them, and they are on no list: not among the posts
  // a page shows, and not what the filter for people with posts on X goes by.
  assert.deepEqual([s.signalKeys().sort(), s.personSignals('mae')], [['agents', 'java-8', 'queue'], ['java-8']]);
  for (const record of [...Object.values(s.signals), ...Object.values(s.toolsUsed)] as any[]) assert.ok(!record.evidence.includes(p23) && !record.evidence.includes(p24));
  assert.deepEqual([s.posts.includes(p23), s.posts.includes(p24), s.postHome(p23), s.postTool(p23)], [false, false, undefined, undefined]);
  // Account search is the one place that finds them, by her words, as the sources they are. Each opens
  // as a source by itself, and its “Open source” is the post on X. Nobody else's kept post is found.
  const foundPosts = s.searchIndex().filter((entry) => entry.scope === 'posts');
  assert.deepEqual(foundPosts.map((entry) => entry.key), s.heldPosts);
  assert.deepEqual(foundPosts.filter((entry) => entry.key === p23).map((entry) => [entry.title, entry.details, entry.href, entry.source]), [['Mae Jemison', [weighing.passage], `${base}?evidence=${p23}`, 'https://x.com/maej/status/23']]);
  assert.ok(s.searchIndex().every((entry) => !JSON.stringify(entry).includes('x.com/dv/status/9') && entry.title !== 'Dorothy Vaughan'));
  // Nothing is deleted for that. The account still holds them as sources in her own words, so an address
  // that opened one still lands, on the post as a source over the Signals list and no longer as a post.
  assert.deepEqual(s.heldPosts, [p23, p22, p21, p24, p18]);
  assert.deepEqual([s.unsupported('posts'), s.hasRecord('posts', p23), s.to('posts', p23), s.postSheetHref(p23)], [undefined, true, `${base}/signals?evidence=${p23}`, `${base}?evidence=${p23}`]);
  const kept = s.evidence[p23];
  assert.deepEqual([kept.quote, kept.context, kept.date, kept.type, kept.author], [weighing.passage, 'What Mae Jemison says about her own work.', '3 Dec 2026', 'Employee statement', 'mae']);
  // The post kept for somebody who is not published is not held at all.
  assert.equal(Object.values(s.evidence).some((source: any) => source.path === 'x.com/dv/status/9'), false);
  // A post kept twice, or kept and cited, is one source: a post is held by its address.
  const twice = researched((account) => {
    own(account);
    account.signals.posts.push({ id: 'post-d', person: { name: 'Mae Jemison', key: 'mae' }, source: { ...remote, passage: 'for my own side projects' }, ...stamp });
  });
  assert.deepEqual([twice.heldPosts.length, twice.posts.length], [5, 3]);
  // Once a refresh publishes a kept post as a finding, it is a signal like any other: on the list, among
  // its author's signals, and shown with her words. The kept record beside it changes nothing.
  const promoted = researched((account) => {
    own(account);
    account.signals.findings.push({ id: 'build-tooling', title: 'Mae Jemison is weighing how much build tooling to move', summary: 'She wrote that she is thinking about how much of the build tooling could move without being locked in.', kind: 'Tooling', strength: 'moderate', people: [{ name: 'Mae Jemison', key: 'mae' }], sources: [weighing], ...stamp });
  });
  const q23 = Object.keys(promoted.evidence).find((k) => promoted.evidence[k].path === 'x.com/maej/status/23')!;
  assert.deepEqual([promoted.signals['build-tooling'].person, promoted.signals['build-tooling'].evidence, promoted.personSignals('mae').sort()], ['mae', [q23], ['build-tooling', 'java-8']]);
  assert.deepEqual([promoted.posts.includes(q23), promoted.postHome(q23), promoted.to('posts', q23)], [true, { section: 'signals', key: 'build-tooling' }, `${base}/signals/build-tooling?evidence=${q23}`]);

  // A kept post is held to the handle it is on, exactly as a finding is. While @maej is only a candidate
  // none of her posts is held, kept or cited, and all are held again once a public page confirms it.
  const holding = (evidence: object) => (account: any) => {
    own(account);
    account.x = { handles: [{ handle: 'maej', owner: 'person', person: 'Mae Jemison', evidence, verifiedAt: '2026-12-01T09:00:00.000Z', runId: 'run-1' }], searches: [] };
  };
  const candidate = researched(holding({ kind: 'profile', provider: 'A provider', person: 'mae' }));
  assert.deepEqual([candidate.posts, candidate.heldPosts, candidate.unsupported('posts'), candidate.hasRecord('tools', 'terminal-agent--personal-mae'), candidate.hasRecord('tools', 'terminal-agent--platform')], [[], [], 'Not collected yet.', false, true]);
  const confirmed = researched(holding({ kind: 'page', url: 'https://northwind.example/team', tie: 'card', shown: 'Mae Jemison → x.com/maej' }));
  assert.deepEqual([confirmed.heldPosts.length, confirmed.posts.length], [5, 3]);
});

test('account search finds every source by its passage and every post a search of X returned, each as evidence that opens, and nothing the record does not stand behind', () => {
  // Read on 10 June 2026, as the signals above are, so the order the record is read in does not follow the clock.
  const JUNE = Date.UTC(2026, 5, 10);
  // A handle a page of the company's own site ties to a person or to the company, and what the search
  // of X saves for one post it returned: X's own words under the address X returned it for.
  const tied = (handle: string, owner: string, person?: string) => ({ handle, owner, person, evidence: { kind: 'page', url: 'https://northwind.example/team', tie: owner === 'account' ? 'site_link' : 'card', shown: 'x.com/' + handle }, verifiedAt: '2026-12-07T10:01:00.000Z', runId: 'run-2' });
  const returned = (path: string, text: string, name: string, over: object = {}) => ({ url: 'https://' + path, canonical: path, provider: 'X', kind: 'post', text, author: { name }, date: '2026-06-01', at: '2026-12-07T10:02:30.000Z', runId: 'run-2', ...over });
  const SUITE =
    'We spent the autumn untangling the fleet scheduler and most of it went to plan. The part nobody warns you about is the flaky integration suite: forty minutes a run, and a third of the failures are not ours. We are rewriting the slowest tests first and measuring every week.';
  const REPLY = 'Agreed. We tried the hosted runners first and went back to our own after a month.';
  const HIRING = 'We are hiring platform engineers in Leeds to work on the fleet scheduler.';
  // The whole of the post the Java 8 signal cites one sentence of.
  const WHOLE = xPost.passage + ' Each still depends on a library nobody has touched in three years.';
  // What the record also holds and no search may find. Each is worded so that finding it would show.
  const hidden = {
    candidate: 'Annie’s candidate handle says the pilot slipped.',
    unpublished: 'Dorothy says sales tooling is under review.',
    stranger: 'An account the record does not hold repeats the rumour.',
    linkedin: 'Our platform group is looking at agents for dependency upgrades.',
    misnamed: 'Saved under another name than the handle’s holder.',
    unnamed: 'A post at an address that names no account.',
    leftOut: 'Says nothing a rep can act on.',
    reading: 'The search model’s own sentence about the post.',
    withdrawn: 'X later showed this post on another account.',
    retired: 'The team set the hosted runners aside.',
    withheld: 'Unverified words attributed to Annie.',
  };
  const withPosts = (change: (account: any) => void = () => {}) =>
    researched((account) => {
      account.x = {
        handles: [
          tied('maej', 'person', 'Mae Jemison'),
          tied('northwindhq', 'account'),
          // Verified, for somebody the account never published.
          tied('dv', 'person', 'Dorothy Vaughan'),
          // Only a provider's profile ties this one to Annie.
          { handle: 'annie_e', owner: 'person', person: 'Annie Easley', evidence: { kind: 'profile', provider: 'A provider', person: 'annie' }, verifiedAt: '2026-12-07T10:01:00.000Z', runId: 'run-2' },
        ],
        // The saved search still names a post the receipts no longer hold, with the search model's own sentence.
        searches: [{ key: 'survey', runId: 'run-2', at: '2026-12-07T10:02:00.000Z', query: 'survey', handles: ['maej'], survey: true, outcome: { status: 'found', sources: [{ url: 'https://x.com/maej/status/99', date: '2026-06-02', text: hidden.withdrawn, passage: hidden.withdrawn, reading: hidden.reading, author: { name: 'Mae Jemison', handle: 'maej', key: 'mae' } }] } }],
        discovery: [{ key: 'annie', runId: 'run-2', at: '2026-12-07T10:01:30.000Z', outcome: 'candidate_unconfirmed', email: 'none', tried: [], settled: true, attempts: 1, detail: 'A lookup suggested a profile.' }],
      };
      account.signals.receipts = [
        returned('x.com/maej/status/40', SUITE, 'Mae Jemison', { date: '2026-06-04' }),
        returned('x.com/maej/status/41', REPLY, 'Mae Jemison', { kind: 'reply', date: '2026-06-06' }),
        returned('x.com/northwindhq/status/50', HIRING, 'Northwind Robotics', { date: '2026-06-02' }),
        returned('x.com/maej/status/18', WHOLE, 'Mae Jemison', { date: '2026-06-05' }),
        returned('x.com/annie_e/status/60', hidden.candidate, 'Annie Easley'),
        returned('x.com/dv/status/61', hidden.unpublished, 'Dorothy Vaughan'),
        returned('x.com/stranger/status/62', hidden.stranger, 'Mae Jemison'),
        returned('www.linkedin.com/posts/mae-activity-7', hidden.linkedin, 'Mae Jemison', { provider: 'Crustdata, through Deepline' }),
        returned('x.com/maej/status/63', hidden.misnamed, 'Someone Else'),
        returned('x.com/i/status/64', hidden.unnamed, 'Mae Jemison'),
      ];
      account.signals.postsLeftOut = [{ url: 'https://x.com/maej/status/41', canonical: 'x.com/maej/status/41', reason: hidden.leftOut, at: '2026-12-07T10:03:30.000Z', runId: 'run-2' }];
      account.signals.retired = [{ id: 'runners', title: 'Hosted runners were dropped', summary: hidden.retired, kind: 'Tooling', strength: 'weak', people: [], sources: [cited('https://northwind.example/engineering/runners', 'northwind.example', hidden.retired)], ...stamp, retired: { at: '2026-12-07T10:04:00.000Z', runId: 'run-2', reason: 'Set aside.' } }];
      // Withheld: it cites a post as Annie's own words on the handle that is only a candidate.
      account.signals.findings.push({ id: 'slipped', title: 'The pilot slipped', summary: hidden.withheld, kind: 'Tooling', strength: 'weak', people: [{ name: 'Annie Easley', key: 'annie' }], sources: [cited('https://x.com/annie_e/status/70', 'X', hidden.withheld, { relation: 'employee_statement', date: '2026-06-03', author: { name: 'Annie Easley', key: 'annie' } })], ...stamp });
      change(account);
    }, JUNE);

  const s = withPosts();
  const at = (path: string) => Object.keys(s.evidence).find((k) => s.evidence[k].path === path)!;
  const [p18, p40, p41, p50] = ['maej/status/18', 'maej/status/40', 'maej/status/41', 'northwindhq/status/50'].map((path) => at('x.com/' + path));
  const [page, said, file, vendor] = ['northwind.example/engineering/java-8', 'conf.example.org/talks/42', 'github.com/northwind/platform/blob/HEAD/AGENTS.md', 'vendor.example.dev/customers/northwind'].map(at);
  const index = s.searchIndex();
  const order = s.searchScopes.map(([scope]) => scope);
  const find = (term: string, from = index) => searchOrder(from, term, order).map((entry) => entry.scope + ':' + entry.key);
  const hit = (scope: string, key: string) => index.find((entry) => entry.scope === scope && entry.key === key)!;
  assert.ok([p18, p40, p41, p50, page, said, file, vendor].every(Boolean));

  // ---- Posts. The one the signal cites, then what the search of X returned that nothing cites, the
  // latest first. Each is named for whose words it is: the published person the handle stands as the
  // account of, or the company for its own account. A reply is marked as one.
  assert.deepEqual(index.filter((entry) => entry.scope === 'posts').map((entry) => entry.key), [p18, p41, p40, p50]);
  assert.deepEqual([p40, p41, p50].map((k) => [hit('posts',k).title, hit('posts',k).details, hit('posts',k).tag, hit('posts',k).href, hit('posts',k).source]), [
    ['Mae Jemison', [SUITE], undefined, `${base}?evidence=${p40}`, 'https://x.com/maej/status/40'],
    ['Mae Jemison', [REPLY], 'Reply', `${base}?evidence=${p41}`, 'https://x.com/maej/status/41'],
    ['Northwind Robotics', [HIRING], undefined, `${base}?evidence=${p50}`, 'https://x.com/northwindhq/status/50'],
  ]);
  assert.deepEqual([hit('posts',p40).initials, Boolean(hit('posts',p40).photo), hit('posts',p50).initials, hit('posts',p50).photo], ['MJ', true, 'NR', undefined]);
  // Enter opens the post as a source: a record with its author, where and when it was posted, its own
  // words and the page it opens. The address names a source the account holds, so it lands.
  const opened = (k: string) => [s.evidence[k].source, s.evidence[k].label, s.evidence[k].url, s.evidence[k].date, s.evidence[k].author, s.evidence[k].byline, s.evidence[k].type, s.evidence[k].quote, s.evidence[k].context];
  assert.deepEqual(opened(p40), ['X', 'Mae Jemison on X', 'https://x.com/maej/status/40', '4 Jun 2026', 'mae', undefined, 'Employee statement', SUITE, '']);
  assert.deepEqual(opened(p50), ['X', 'Northwind Robotics on X', 'https://x.com/northwindhq/status/50', '2 Jun 2026', undefined, 'Northwind Robotics', 'Company post', HIRING, '']);
  assert.deepEqual([s.sourceKind(p40), s.sourceWhere(p40), s.sourceWhere(p50), s.sourceName(p50), s.sourceOpen(p41, hit('posts',p41).href!)], ['x', { icon: true, text: '@maej' }, { icon: true, text: '@northwindhq' }, 'Northwind Robotics on X', { href: 'https://x.com/maej/status/41', external: true }]);
  // Being found makes none of them anything else. No signal or tool rests on one, none is among the
  // posts a page counts or filters by, and none is a record of the posts section.
  assert.deepEqual([s.posts, s.heldPosts, s.signalKeys().sort(), s.personSignals('mae'), s.unsupported('posts')], [[p18], [p18], ['agents', 'java-8', 'queue'], ['java-8'], undefined]);
  for (const held of [...Object.values(s.signals), ...Object.values(s.toolsUsed)] as any[]) assert.ok(![p40, p41, p50].some((k) => held.evidence.includes(k)));
  assert.deepEqual([p40, p41, p50].map((k) => [s.hasRecord('posts', k), s.postHome(k)]), [[false, undefined], [false, undefined], [false, undefined]]);

  // ---- Found by their words, whatever the case typed, with the stretch around the match to show.
  assert.deepEqual(find('flaky integration suite'), ['posts:' + p40]);
  assert.deepEqual(find(' FLEET scheduler '), ['posts:' + p40, 'posts:' + p50]);
  assert.deepEqual(find('hosted runners'), ['posts:' + p41]);
  const shot = snippet(shownDetail(hit('posts',p40), 'flaky integration suite')!, 'flaky integration suite');
  assert.ok(shot.startsWith('…') && shot.includes('flaky integration suite') && shot.length <= SNIPPET + 2 && SUITE.includes(shot.replace(/^…|…$/g, '')), shot);
  // A post the account already holds as a source is one row and one record. It is found by the rest of
  // its words too, and still opens on the signal that cites it, whose excerpt is the passage cited.
  assert.deepEqual(find('nobody has touched'), ['posts:' + p18]);
  assert.deepEqual(
    [hit('posts',p18).details, hit('posts',p18).more, shownDetail(hit('posts',p18), 'nobody has touched'), shownDetail(hit('posts',p18), ''), hit('posts',p18).href, s.evidence[p18].quote],
    [[xPost.passage], [WHOLE], WHOLE, xPost.passage, `${base}?signal=java-8&evidence=${p18}`, xPost.passage],
  );
  assert.equal(Object.keys(s.evidence).filter((k) => s.evidence[k].path === 'x.com/maej/status/18').length, 1);

  // ---- Every other source: the page, the talk, the repository file and the vendor's page. Each is
  // found by the passage it is cited for and by what that passage supports, under the name the pages
  // give it, with where and when it was published. Enter opens it on the signal or the tool that rests
  // on it, and “Open source” the page itself.
  assert.deepEqual(index.filter((entry) => entry.scope === 'sources').map((entry) => [entry.key, entry.title, entry.details, entry.meta, entry.href, entry.source]), [
    [page, 'Retiring Java 8', [blog.passage, blog.supports], 'northwind.example · 2 Apr 2026', `${base}?signal=java-8&evidence=${page}`, blog.url],
    [said, 'Mary Jackson on conf.example.org', [talk.passage, talk.supports], 'conf.example.org · 2026', `${base}?signal=queue&evidence=${said}`, talk.url],
    [file, 'GitHub', [repoFile.passage, repoFile.supports], 'Undated', `${base}?signal=agents&evidence=${file}`, repoFile.url],
    [vendor, 'vendor.example.dev', [vendorPage.passage, vendorPage.supports], 'Mar 2026', `${base}/tools/cursor-like--company-wide?evidence=${vendor}`, vendorPage.url],
  ]);
  // A signal is found by what its sources add up to, and its record leads the source it rests on.
  assert.deepEqual(find('every java 8 service'), ['signals:java-8', 'sources:' + page]);
  assert.deepEqual(find('rolled it out'), ['sources:' + vendor]);
  assert.deepEqual(find('how many services are left'), ['signals:java-8']);
  // Every result that is a source names a source the account holds, so its address lands.
  for (const entry of index.filter((found) => found.scope === 'posts' || found.scope === 'sources')) assert.ok(s.evidence[new URL(entry.href!, 'http://x').searchParams.get('evidence')!], entry.key);

  // ---- What stays out. A post on a handle that is only a candidate, one by somebody never published,
  // one on an account the record does not hold, one saved under another name, one whose address names
  // no account, and another provider's result held under an address its own link does not name (what that
  // provider's receipts are found by is the next test). The research's note on a post it left out, the search
  // model's sentence, a post only the saved search still names, a retired finding and a withheld one.
  const drawn = JSON.stringify(index);
  for (const [name, words] of Object.entries(hidden)) assert.ok(!drawn.includes(words), name);
  assert.doesNotMatch(drawn, /annie_e|x\.com\/dv|x\.com\/stranger|status\/(63|64|99)|linkedin\.com\/posts|Someone Else|A Third|Dorothy|@northwind\.example|Ask how they are staffed|Set aside|A lookup suggested|The pilot slipped|Hosted runners were dropped/);

  // ---- Whose words a post is, is read from the record on the day. Once a page ties Annie's handle to
  // her, the post the search returned on it is found as hers. While Mae's is only a candidate, nothing
  // returned on it is found, and neither is the post the signal cited: the company's own post still is.
  const confirmed = withPosts((account) => void (account.x.handles[3] = tied('annie_e', 'person', 'Annie Easley')));
  assert.deepEqual(confirmed.searchIndex().filter((entry) => entry.details[0] === hidden.candidate).map((entry) => [entry.scope, entry.title, entry.source]), [['posts', 'Annie Easley', 'https://x.com/annie_e/status/60']]);
  const doubted = withPosts((account) => void (account.x.handles[0] = { ...account.x.handles[0], evidence: { kind: 'profile', provider: 'A provider', person: 'mae' } }));
  assert.deepEqual(doubted.searchIndex().filter((entry) => entry.scope === 'posts').map((entry) => entry.title), ['Northwind Robotics']);
  assert.ok(![SUITE, REPLY, xPost.passage].some((words) => JSON.stringify(doubted.searchIndex()).includes(words)));
  // A record no search of X saved anything on is searched as it was: nothing is made up for it.
  assert.equal(researched(() => {}, JUNE).searchIndex().filter((entry) => entry.scope === 'posts').length, 1);
  assert.deepEqual(m.searchIndex().filter((entry) => entry.scope === 'posts' || entry.scope === 'sources'), []);

  // ---- A run that returned as many posts as a record keeps, each longer than a post is kept at.
  // Every one is found, and no text in the index outgrows its allowance.
  const many = withPosts((account) => void (account.signals.receipts = Array.from({ length: 150 }, (_, n) => returned('x.com/maej/status/' + (1000 + n), `Post ${n} ` + 'about the scheduler rewrite '.repeat(80), 'Mae Jemison'))));
  const rows = many.searchIndex().filter((entry) => entry.scope === 'posts');
  assert.equal(rows.length, 151);
  assert.ok(many.searchIndex().every((entry) => [...entry.details, ...(entry.more ?? [])].every((text) => text.length <= 1200)));
  assert.deepEqual(find('post 149 about', many.searchIndex()).length, 1);
});

test('account search finds what a provider captured of a job post or a LinkedIn post, cited or not, as a source that is nobody’s', () => {
  const JUNE = Date.UTC(2026, 5, 10);
  // A receipt as the agent's searches of the index save one (receiptOf in apps/agent/lib/crust-signals.ts,
  // through saveReceipts in apps/agent/lib/signals.ts): the item's own address, that address in the form
  // sources are compared by, what the item is, its own words and its day. A post or a comment also carries
  // the name and the role the index gave for its author, and a job post carries neither.
  const captured = (url: string, kind: string, text: string, date: string, over: object = {}) => ({ url, canonical: url.replace(/^https:\/\/(www\.)?/, ''), provider: 'Crustdata, through Deepline', kind, text, date, at: '2026-12-07T10:02:40.000Z', runId: 'run-2', ...over });
  // A job description longer than one line of the index holds. What it is searched for sits past that line.
  const ROLE = 'Senior Reliability Engineer. ' + 'You will own the on-call tooling for the fleet scheduler and keep its runbooks current. '.repeat(16) + 'You will measure failure scenarios across the fleet and report on them every week.';
  const WAREHOUSE = 'Staff Data Engineer. You will rebuild the telemetry warehouse that the routing team reads every morning.';
  const FARM = 'We finally moved the nightly regression farm onto spot capacity, and the bill fell by a third.';
  const MIRROR = 'Same here: our canary rollouts stall whenever the artifact mirror lags behind.';
  // A job post a finding cites one sentence of, and what the index returned for the same address.
  const PASSAGE = 'You will evaluate coding agents for the platform group.';
  const LISTING = 'Platform Engineer, Developer Tools. ' + PASSAGE + ' The team keeps a ledger of flaky deploys and reviews it on Thursdays.';
  const citedJob = cited('https://jobs.ashbyhq.com/northwind/2a2a', 'jobs.ashbyhq.com', PASSAGE, { relation: 'job_posting', date: '2026-05-20', title: 'Platform Engineer, Developer Tools', supports: 'A job post says the role evaluates coding agents.' });
  const [ASHBY, GREENHOUSE, MIRRORED, POST, COMMENT] = [
    'https://jobs.ashbyhq.com/northwind/5b1c0d7e-0f8a-4f0e-9d53-2a7c4f1e8b10',
    'https://boards.greenhouse.io/northwind/jobs/4412?gh_jid=4412',
    'https://www.linkedin.com/jobs/view/4100200300',
    'https://www.linkedin.com/posts/platform-notes-activity-7300000000000000001-AbCd',
    'https://www.linkedin.com/feed/update/activity-7300000000000000002/comment-7300000000000000009',
  ];
  // What the record also holds and no search may find. Each is worded so that finding it would show.
  const hidden = {
    otherProvider: 'A listing another provider returned for the depot team.',
    notAnItem: 'mae@northwind.example, mobile 0113 496 0000, matched on a profile lookup.',
    offLinkedin: 'A post the index placed on a site that is not LinkedIn.',
    onX: 'A post on X that the index returned and X did not.',
    otherAddress: 'Held under an address its own link does not open.',
    insecure: 'A listing at an address that is not https.',
  };
  const receipts = [
    captured(ASHBY, 'job', ROLE, '2026-06-03'),
    captured(GREENHOUSE, 'job', WAREHOUSE, '2026-06-02'),
    // The same listing at a second address, word for word.
    captured(MIRRORED, 'job', ROLE, '2026-06-01'),
    // Under the name of a published person, and under the name of nobody the account holds.
    captured(POST, 'post', FARM, '2026-06-04', { author: { name: 'Mae Jemison', role: 'VP of Engineering' } }),
    captured(COMMENT, 'comment', MIRROR, '2026-05-30', { author: { name: 'Someone Else', role: 'Recruiter at Another Company' } }),
    captured(citedJob.url, 'job', LISTING, '2026-05-20'),
    captured('https://jobs.ashbyhq.com/northwind/9c9c', 'job', hidden.otherProvider, '2026-06-02', { provider: 'Another provider' }),
    captured('https://www.linkedin.com/in/mae', 'profile', hidden.notAnItem, '2026-06-02', { author: { name: 'Mae Jemison' } }),
    captured('https://forum.example.org/posts/77', 'post', hidden.offLinkedin, '2026-06-02'),
    captured('https://x.com/maej/status/90', 'post', hidden.onX, '2026-06-02', { author: { name: 'Mae Jemison' } }),
    captured('https://jobs.ashbyhq.com/northwind/7d7d', 'job', hidden.otherAddress, '2026-06-02', { canonical: 'jobs.ashbyhq.com/northwind/0000' }),
    captured('http://jobs.ashbyhq.com/northwind/6e6e', 'job', hidden.insecure, '2026-06-02', { canonical: 'jobs.ashbyhq.com/northwind/6e6e' }),
    captured('https://jobs.ashbyhq.com/northwind/5f5f', 'job', '   ', '2026-06-02'),
  ];
  // The record with a finding that cites the job post, and the step of the run that searched for it.
  const withCaptured = (change: (account: any) => void = () => {}) =>
    researched((account) => {
      account.signals.findings.push({ id: 'hiring', title: 'A job post asks for someone to evaluate coding agents', summary: 'The platform group is hiring an engineer whose work includes evaluating coding agents.', kind: 'Tooling', strength: 'weak', people: [], team: 'Platform', sources: [citedJob], ...stamp });
      account.run.steps.push({ at: '2026-12-07T10:02:35.000Z', label: 'Search the company’s job posts for “failure scenarios”', status: 'done', detail: '3 sources', source: 'Job posts' });
      change(account);
    }, JUNE);
  const bare = withCaptured();
  const s = withCaptured((account) => void (account.signals.receipts = structuredClone(receipts)));

  // ---- What is read of the record: the items this provider's searches save, each once, the latest
  // first, with its address, its words and its day. No name and no role is read of any.
  assert.deepEqual(
    sourceReceipts({ signals: { receipts } } as any).map((item: any) => [item.kind, item.publisher, item.url, Object.keys(item).sort().join()]),
    [
      ['post', 'LinkedIn', POST, 'canonical,date,kind,publisher,text,url'],
      ['job', 'jobs.ashbyhq.com', ASHBY, 'canonical,date,kind,publisher,text,url'],
      ['job', 'boards.greenhouse.io', GREENHOUSE, 'canonical,date,kind,publisher,text,url'],
      ['job', 'LinkedIn', MIRRORED, 'canonical,date,kind,publisher,text,url'],
      ['comment', 'LinkedIn', COMMENT, 'canonical,date,kind,publisher,text,url'],
      ['job', 'jobs.ashbyhq.com', citedJob.url, 'canonical,date,kind,publisher,text,url'],
    ],
  );
  assert.deepEqual([sourceReceipts(structuredClone(record)), sourceReceipts({ signals: { receipts: [...receipts, ...receipts] } } as any).length], [[], 6]);

  const at = (path: string) => Object.keys(s.evidence).find((k) => s.evidence[k].path === path);
  const [ashby, greenhouse, post, comment, listing] = [ASHBY, GREENHOUSE, POST, COMMENT, citedJob.url].map((url) => at(url.replace(/^https:\/\/(www\.)?/, ''))) as string[];
  assert.ok([ashby, greenhouse, post, comment, listing].every(Boolean));
  const uncited = [post, ashby, greenhouse, comment];
  const index = s.searchIndex();
  const sources = (model: typeof s) => model.searchIndex().filter((entry) => entry.scope === 'sources');
  const order = s.searchScopes.map(([scope]) => scope);
  const find = (term: string) => searchOrder(index, term, order).map((entry) => entry.scope + ':' + entry.key);
  const hit = (key: string) => index.find((entry) => entry.scope === 'sources' && entry.key === key)!;

  // ---- Each one nothing cites is a source of its own, after the sources the account already held, the
  // latest first. It is named for what it is, with where and when it was published, Enter opens its
  // record and “Open source” the page itself.
  assert.deepEqual(sources(s).map((entry) => entry.key), [...sources(bare).map((entry) => entry.key), ...uncited]);
  assert.deepEqual(uncited.map((k) => [hit(k).title, hit(k).meta, hit(k).href, hit(k).source]), [
    ['LinkedIn post', 'LinkedIn · 4 Jun 2026', `${base}?evidence=${post}`, POST],
    ['Job post', 'jobs.ashbyhq.com · 3 Jun 2026', `${base}?evidence=${ashby}`, ASHBY],
    ['Job post', 'boards.greenhouse.io · 2 Jun 2026', `${base}?evidence=${greenhouse}`, GREENHOUSE],
    ['LinkedIn comment', 'LinkedIn · 30 May 2026', `${base}?evidence=${comment}`, COMMENT],
  ]);
  // The record it opens: where it is, what it is called, the page, the day, the words as they were
  // captured, and what kind of item they are of. It has no author and no byline.
  const opened = (k: string) => [s.evidence[k].source, s.evidence[k].label, s.evidence[k].url, s.evidence[k].date, s.evidence[k].type, s.evidence[k].quote, s.evidence[k].context, s.evidence[k].receipt, s.evidence[k].author, s.evidence[k].byline];
  assert.deepEqual(opened(ashby), ['jobs.ashbyhq.com', 'Job post', ASHBY, '3 Jun 2026', 'Job post', ROLE, '', 'job', undefined, undefined]);
  assert.deepEqual(opened(greenhouse), ['boards.greenhouse.io', 'Job post', GREENHOUSE, '2 Jun 2026', 'Job post', WAREHOUSE, '', 'job', undefined, undefined]);
  assert.deepEqual(opened(post), ['LinkedIn', 'LinkedIn post', POST, '4 Jun 2026', 'Post', FARM, '', 'post', undefined, undefined]);
  assert.deepEqual(opened(comment), ['LinkedIn', 'LinkedIn comment', COMMENT, '30 May 2026', 'Comment', MIRROR, '', 'comment', undefined, undefined]);

  // ---- Found by their words, whatever the case typed, also by words past the first line of a long one.
  assert.deepEqual(find('measure failure scenarios'), ['sources:' + ashby]);
  assert.deepEqual(find(' TELEMETRY warehouse '), ['sources:' + greenhouse]);
  assert.deepEqual(find('regression farm'), ['sources:' + post]);
  assert.deepEqual(find('artifact mirror'), ['sources:' + comment]);
  assert.ok(snippet(shownDetail(hit(ashby), 'measure failure scenarios')!, 'measure failure scenarios').includes('measure failure scenarios'));
  // All of a long text is carried, in lines no longer than any other, and words typed together are
  // together in one of them wherever a line ends.
  const lines = [...hit(ashby).details, ...(hit(ashby).more ?? [])];
  assert.ok(ROLE.length > 1200 && lines.length === 2 && lines.every((line) => line.length <= 1200));
  for (let from = 0; from + 60 <= ROLE.length; from += 13) assert.ok(lines.some((line) => line.includes(ROLE.slice(from, from + 60))), String(from));
  // A short one is one line, and is not carried twice.
  assert.deepEqual([hit(post).details, hit(post).more], [[FARM], undefined]);

  // ---- The job post a finding cites is one row and one record. Its excerpt is still the passage cited
  // and it still opens on the signal that cites it, under the name the citation gave it. It is found by
  // the rest of the words the provider captured too.
  assert.deepEqual(find('ledger of flaky deploys'), ['sources:' + listing]);
  const { more, ...row } = hit(listing);
  assert.deepEqual([row, more], [sources(bare).find((entry) => entry.key === listing), [LISTING]]);
  assert.deepEqual([hit(listing).title, hit(listing).details, hit(listing).href, shownDetail(hit(listing), '')], ['Platform Engineer, Developer Tools', [PASSAGE, citedJob.supports], `${base}?signal=hiring&evidence=${listing}`, PASSAGE]);
  assert.deepEqual([s.evidence[listing].quote, s.evidence[listing].whole, s.evidence[listing].receipt, bare.evidence[listing].whole, bare.evidence[listing].receipt], [PASSAGE, LISTING, 'job', undefined, undefined]);
  assert.equal(Object.keys(s.evidence).filter((k) => s.evidence[k].path === 'jobs.ashbyhq.com/northwind/2a2a').length, 1);

  // ---- The same words at a second address are one source, not two: the listing is found once.
  assert.equal(at('linkedin.com/jobs/view/4100200300'), undefined);
  assert.equal(index.filter((entry) => JSON.stringify(entry).includes('measure failure scenarios')).length, 1);

  // ---- Nobody is credited. A post saved under a published person's name is not found as hers, is not
  // on her record and is not among the posts. A name the account does not hold reaches nothing at all.
  assert.doesNotMatch(JSON.stringify([index.filter((entry) => uncited.includes(entry.key)), uncited.map((k) => s.evidence[k])]), /Mae Jemison|VP of Engineering|Someone Else|Recruiter/);
  assert.doesNotMatch(JSON.stringify([index, s.evidence]), /Someone Else|Recruiter at Another Company/);
  assert.ok(!find('mae jemison').some((id) => uncited.some((k) => id === 'sources:' + k)));
  // Being found makes none of them anything else. Everything the account showed before is as it was.
  assert.deepEqual(index.filter((entry) => entry.scope !== 'sources'), bare.searchIndex().filter((entry) => entry.scope !== 'sources'));
  assert.deepEqual([s.posts, s.heldPosts, s.signalKeys(), s.personSignals('mae'), s.unsupported('posts')], [bare.posts, bare.heldPosts, bare.signalKeys(), bare.personSignals('mae'), bare.unsupported('posts')]);
  for (const held of [...Object.values(s.signals), ...Object.values(s.toolsUsed)] as any[]) assert.ok(!uncited.some((k) => held.evidence.includes(k)));
  assert.deepEqual(uncited.map((k) => [s.hasRecord('posts', k), s.postHome(k)]), uncited.map(() => [false, undefined]));
  assert.ok(!Object.values(bare.evidence).some((source: any) => source.receipt));

  // ---- What stays out. Another provider's result, an entry that is no public item, a post the index
  // placed off LinkedIn or on X, a link that is not the address held, an address that is not https and an
  // item with no words. No lookup of a person's contact and no step of the run is searched either.
  const drawn = JSON.stringify([index, s.evidence]);
  for (const [name, words] of Object.entries(hidden)) assert.ok(!drawn.includes(words), name);
  assert.doesNotMatch(drawn, /@northwind\.example|496 0000|Search the company’s job posts|northwind\/(9c9c|7d7d|0000|6e6e|5f5f)|forum\.example\.org|status\/90/);
  assert.deepEqual(['linkedin.com/in/mae', 'x.com/maej/status/90', 'forum.example.org/posts/77', 'jobs.ashbyhq.com/northwind/5f5f'].map(at), [undefined, undefined, undefined, undefined]);

  // ---- A capture longer than a receipt holds is read no further than one, and no text in the index
  // outgrows its allowance.
  const long = withCaptured((account) => void (account.signals.receipts = [captured('https://jobs.ashbyhq.com/northwind/1b1b', 'job', 'depot '.repeat(2000), '2026-06-02')]));
  const big = sources(long).find((entry) => long.evidence[entry.key].path === 'jobs.ashbyhq.com/northwind/1b1b')!;
  const carried = [...big.details, ...(big.more ?? [])];
  assert.ok(long.evidence[big.key].quote.length <= 4000 && carried.length <= 4 && carried.every((line) => line.length <= 1200));
});

test('agentic tools are one record per tool and team, labelled by how far their sources go', () => {
  const s = researched();
  // In use first, then a pilot, then what only someone else reports. The same tool at two teams is two records.
  assert.deepEqual(s.confirmedTools().map(([k, t]) => [k, t.signal, t.summary]), [
    ['cloud-agent--not-stated', 'In use', 'The platform repository carries agent instructions.'],
    ['cloud-agent--platform', 'Pilot', 'Platform · A six-week trial on dependency upgrades.'],
    ['cursor-like--company-wide', 'Reported', 'Company-wide · A vendor page says every engineer has it.'],
  ]);
  assert.deepEqual(s.unverifiedTools(), []);
  const pilot = s.toolsUsed['cloud-agent--platform'];
  assert.deepEqual(pilot.details, [['Team', 'Platform'], ['Adoption', 'Pilot'], ['Used for', 'A six-week trial on dependency upgrades.'], ['Vendor', 'A vendor'], ['Named', { person: 'mae' }]]);
  assert.deepEqual([pilot.questions, pilot.category], [['Who decides after the trial?'], 'Cloud agent']);
  // A tool no source places at a team says the team is not known.
  assert.deepEqual(s.toolsUsed['cloud-agent--not-stated'].details[0], ['Team', null]);
  // The tab is headed by the same categories for every researched account, also the ones nothing was found in.
  assert.deepEqual(s.categories.map((category: any) => category.name), ['Cloud agent', 'Coding agent', 'Code review', 'Workflow automation']);
  // The tab lists a tool once, in one card, however many records it has: the trial's two are one tile.
  assert.deepEqual([s.coveredCategories(), s.toolResults('').cards.map((card) => card.findings.length)], [2, [1, 1, 0, 0]]);
  // Searching the tab by a team finds the tool seen at that team, and its tile then opens that record.
  assert.deepEqual(s.toolResults('platform').cards.map((card) => [card.name, card.findings.map((tool) => tool.key)]), [['Cloud agent', ['cloud-agent--platform']]]);
  assert.equal(s.hasRecord('tools', 'comparisons'), false);
  // The overview shows the same tiles: a tool once, opening the record known most firmly. That record
  // states no team here, so the tile names none, and it never borrows the team of the pilot beside it.
  assert.deepEqual(s.overviewTools().map((tool) => [tool.key, tool.records, tool.signal, tool.where]), [
    ['cloud-agent--not-stated', ['cloud-agent--not-stated', 'cloud-agent--platform'], 'In use', undefined],
    ['cursor-like--company-wide', ['cursor-like--company-wide'], 'Reported', undefined],
  ]);
  // Either record opens the tool's record, which lists both in the same order. In that list the one
  // whose sources name a team says which, and a tool recorded once has no list.
  for (const k of ['cloud-agent--platform', 'cloud-agent--not-stated']) assert.deepEqual(s.toolObservations(k), ['cloud-agent--not-stated', 'cloud-agent--platform']);
  assert.deepEqual(s.toolObservations('cursor-like--company-wide'), ['cursor-like--company-wide']);
  assert.deepEqual(['cloud-agent--platform', 'cloud-agent--not-stated', 'cursor-like--company-wide'].map((k) => s.toolPlace(k)), ['Platform', undefined, undefined]);
  // A tool is drawn with its mark. Neither name here is a product the app knows, and no logo client is
  // configured, so each shows the first letter of its name. The vendor the record states is kept.
  assert.deepEqual([s.toolMark('cloud-agent--platform'), s.toolMark('cursor-like--company-wide')], [{ letter: 'C' }, { letter: 'E' }]);
  assert.equal(pilot.vendor, 'A vendor');
});

test('a tool seen at many teams and by a person is one tile on the tab and the overview, and each observation still opens', () => {
  // An account as the agent saves one where a product is everywhere: one record per team, one for a
  // person's own use, and two related products of the same vendor, each filed under two categories.
  const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const at = (name: string, team: string, adoption: string, category = 'Cloud agent') => ({ id: `${slug(name)}--${slug(team)}`, name, category, team, adoption, use: `Seen at ${team}.`, people: [], questions: [], sources: [repoFile], ...stamp });
  const said = (handle: string, who: { name: string; key: string }) => cited(`https://x.com/${handle}/status/31`, 'X', 'I hand my own small fixes to it.', { relation: 'employee_statement', date: '2026-11-30', author: who, supports: `${who.name} says what they use themselves.` });
  const own = (name: string, handle: string, who: { name: string; key: string }, adoption = 'in_use') => ({ id: `${slug(name)}--personal-${who.key}`, name, category: 'Cloud agent', scope: 'personal', team: 'Not stated', adoption, use: 'Hands their own small fixes to it.', people: [who], questions: [], sources: [said(handle, who)], ...stamp });
  const mae = { name: 'Mae Jemison', key: 'mae' };
  const annie = { name: 'Annie Easley', key: 'annie' };
  const s = researched((account) => {
    // Saved in no particular order. A record from before open questions were kept has none.
    account.signals.tools = [
      at('Devin', 'Not stated', 'reported'),
      at('Devin Review', 'Data', 'mentioned', 'Cloud agent'),
      at('Devin', 'Mobile', 'mentioned'),
      at('Devin Oncall', 'Platform', 'evaluating', 'Cloud agent'),
      at('Devin', 'Platform', 'in_use'),
      { ...at('Devin', 'Growth', 'evaluating'), questions: undefined },
      own('Devin', 'maej', mae),
      at('Devin Review', 'Payments', 'pilot', 'Code review'),
      at('Devin', 'Company-wide', 'reported'),
      at('Devin Oncall', 'Infra', 'pilot', 'Workflow automation'),
      at('Devin', 'Data', 'pilot'),
      at('Devin', 'Infra', 'mentioned'),
      at('Devin Review', 'Platform', 'in_use', 'Code review'),
      at('Devin', 'Payments', 'in_use'),
    ];
  });
  const devin = ['devin--payments', 'devin--platform', 'devin--personal-mae', 'devin--data', 'devin--growth', 'devin--infra', 'devin--mobile', 'devin--company-wide', 'devin--not-stated'];
  const review = ['devin-review--platform', 'devin-review--payments', 'devin-review--data'];
  const oncall = ['devin-oncall--infra', 'devin-oncall--platform'];
  const shown = (term: string) => s.toolResults(term).cards.map((card) => [card.name, card.findings.map((tool) => tool.key)]);

  // Fourteen records, three products. Each is one tile on the whole page, in one card, and the count
  // beside a category is the products in it. A category nothing was found in keeps its card.
  assert.equal(Object.keys(s.toolsUsed).length, 14);
  assert.deepEqual(shown(''), [['Cloud agent', ['devin--payments']], ['Coding agent', []], ['Code review', ['devin-review--platform']], ['Workflow automation', ['devin-oncall--infra']]]);
  assert.deepEqual(s.toolResults('').loose, []);
  const tiles = s.toolResults('').cards.flatMap((card) => card.findings);
  // Products of one vendor with different names stay apart, and no record is lost or listed twice.
  assert.deepEqual(tiles.map((tool) => [tool.name, tool.records]), [['Devin', devin], ['Devin Review', review], ['Devin Oncall', oncall]]);
  assert.deepEqual(tiles.flatMap((tool) => tool.records).sort(), Object.keys(s.toolsUsed).sort());
  // What a tile says: how firmly the product is known anywhere, and of whom. Devin is in use at two
  // teams, which is not the nine places it was seen, and never the company. One team's use names the team.
  assert.deepEqual(tiles.map((tool) => [tool.signal, tool.where]), [['In use', '2 teams'], ['In use', 'Platform'], ['Pilot', 'Infra']]);
  // A product filed under two categories sits in the one most of its records name, the earlier on a tie.
  assert.deepEqual(tiles.map((tool) => tool.category), ['Cloud agent', 'Code review', 'Workflow automation']);
  // The overview shows the same three tiles.
  assert.deepEqual(s.overviewTools(), tiles);

  // Every observation is still a record with its own address, and from any of them the product's record
  // lists them all in one order, each by its team or by the person whose own use it is.
  for (const group of [devin, review, oncall]) for (const k of group) {
    assert.ok(s.hasRecord('tools', k), k);
    assert.equal(s.to('tools', k), base + '/tools/' + k);
    assert.deepEqual(s.toolObservations(k), group, k);
  }
  assert.deepEqual(devin.map((k) => [s.toolPlace(k), s.toolsUsed[k].signal]), [
    ['Payments', 'In use'],
    ['Platform', 'In use'],
    ['Mae Jemison', 'Personal use'],
    ['Data', 'Pilot'],
    ['Growth', 'Evaluating'],
    ['Infra', 'Mentioned'],
    ['Mobile', 'Mentioned'],
    ['Company-wide', 'Reported'],
    [undefined, 'Reported'],
  ]);
  // Each record keeps everything it held: its own category, team, sources and open questions.
  assert.deepEqual([s.toolsUsed['devin-review--data'].category, s.toolsUsed['devin-review--platform'].category], ['Cloud agent', 'Code review']);
  assert.deepEqual([s.toolsUsed['devin--growth'].details[0], s.toolsUsed['devin--growth'].questions, s.toolsUsed['devin--growth'].evidence.length], [['Team', 'Growth'], [], 1]);
  assert.deepEqual(s.toolsUsed['devin--personal-mae'].details[0], ['Scope', 'One person’s own use']);

  // Searching the tab narrows it to the products with an observation that matches, by team, person,
  // level, category or name. A tile then opens the observation that matched, and still speaks for the
  // whole product. A product stays in its own card whichever of its records matched.
  assert.deepEqual(shown('payments'), [['Cloud agent', ['devin--payments']], ['Code review', ['devin-review--payments']]]);
  assert.deepEqual(shown('mae jemison'), [['Cloud agent', ['devin--personal-mae']]]);
  assert.deepEqual(shown('pilot'), [['Cloud agent', ['devin--data']], ['Code review', ['devin-review--payments']], ['Workflow automation', ['devin-oncall--infra']]]);
  assert.deepEqual(shown('code review'), [['Code review', ['devin-review--platform']]]);
  assert.deepEqual(shown('cloud agent'), [['Cloud agent', ['devin--payments']], ['Code review', ['devin-review--data']], ['Workflow automation', ['devin-oncall--platform']]]);
  assert.deepEqual(shown('devin review'), [['Code review', ['devin-review--platform']]]);
  assert.deepEqual(shown('DEVIN '), [['Cloud agent', ['devin--payments']], ['Code review', ['devin-review--platform']], ['Workflow automation', ['devin-oncall--infra']]]);
  assert.deepEqual(shown('absent'), []);
  const narrowed = s.toolResults('mae jemison').cards[0].findings[0];
  assert.deepEqual([narrowed.records, narrowed.signal, narrowed.where], [devin, 'In use', '2 teams']);

  // Account search still finds each observation by its own words and opens that one, so nine rows for
  // Devin are nine different places, each with a different line under its name.
  const found = s.searchIndex().filter((entry) => entry.scope === 'tools');
  assert.equal(found.length, 14);
  for (const entry of found) assert.equal(entry.href, base + '/tools/' + entry.key);
  assert.equal(new Set(found.filter((entry) => entry.title === 'Devin').map((entry) => entry.details[0])).size, 9);

  // A name is the same product whatever its case and spacing, and a different name is a different one.
  const spelled = researched((account) => {
    account.signals.tools = [at('Devin', 'Platform', 'in_use'), { ...at('Devin', 'Data', 'pilot'), name: 'DEVIN' }, at('Devin  Review', 'Data', 'pilot', 'Code review'), at('Devin Review', 'Platform', 'mentioned', 'Code review'), at('Devin 2', 'Data', 'mentioned')];
  });
  assert.equal(spelled.toolProducts().length, 3);
  assert.deepEqual([spelled.toolObservations('devin--data'), spelled.toolObservations('devin-review--platform'), spelled.toolObservations('devin-2--data')], [['devin--platform', 'devin--data'], ['devin-review--data', 'devin-review--platform'], ['devin-2--data']]);

  // People are counted apart from teams. Two people's own use is theirs and no team's, and a tool a team
  // and a person only name is known that far of one of each.
  const theirs = researched((account) => void (account.signals.tools = [own('Devin', 'maej', mae), own('Devin', 'annie', annie)]));
  assert.deepEqual(theirs.overviewTools().map((tool) => [tool.key, tool.signal, tool.where]), [['devin--personal-mae', 'Personal use', '2 people']]);
  const named = researched((account) => void (account.signals.tools = [own('Devin', 'maej', mae, 'mentioned'), at('Devin', 'Platform', 'mentioned')]));
  assert.deepEqual(named.overviewTools().map((tool) => [tool.key, tool.signal, tool.where]), [['devin--platform', 'Mentioned', '1 team, 1 person']]);

  // An account nothing was researched for has no tools to list, and one whose research found none has
  // its empty categories.
  assert.deepEqual([m.overviewTools(), m.toolProducts()], [[], []]);
  const none = researched((account) => void (account.signals.tools = []));
  assert.deepEqual([none.overviewTools(), none.toolResults('').cards.map((card) => card.findings.length)], [[], [0, 0, 0, 0]]);
});

test('the recommended outreach names one published person, with the signals it rests on', () => {
  const s = researched();
  // One person, the agent's note as written, and only the signals the account holds. This record gives a
  // reason to write now and no basis for it, as records did before the reason was tied to a source. The
  // page leaves such a reason out.
  const note = { person: 'mae', text: 'Mae leads engineering and wrote that the last twelve services are the hard ones. Ask how they are staffed.', signals: ['java-8'] };
  assert.deepEqual(s.outreach(), { ...note, whyNow: undefined });
  // Recorded on the page that states the June 30 date, the reason is shown until that day is over and
  // not after, whatever else the account holds. The page compares the one saved moment, and asks the
  // agent's own rule whether the passage saved with the reason states the event it was recorded on.
  const tied = (account: any) => void (account.outreach.whyNowBasis = { finding: 'java-8', url: blog.url, passage: blog.passage, date: '2026-04-02', event: '2026-06-30', until: '2026-07-01T00:00:00.000Z' });
  assert.deepEqual(researched(tied, Date.UTC(2026, 5, 30, 23)).outreach(), { ...note, whyNow: 'The retirement date is June 30.' });
  assert.deepEqual([researched(tied, Date.UTC(2026, 6, 1)).outreach(), researched(tied).outreach()], [{ ...note, whyNow: undefined }, { ...note, whyNow: undefined }]);
  // A reason saved on an event its passage does not state is left out, though the moment saved with it is
  // still ahead: a number, a month and a year that only share a passage are not June 30, and a year
  // written with the date is the year meant. Nothing is researched again for that.
  const unstated = (passage: string, date: string) => (account: any) => void (account.outreach.whyNowBasis = { finding: 'java-8', url: blog.url, passage, date, event: '2026-06-30', until: '2026-07-01T00:00:00.000Z' });
  assert.deepEqual(
    [unstated('We moved 30 services in June. The pilot ended on May 12, 2026.', '2026-06-01'), unstated('We retired the last Java 8 service on June 30, 2025.', '2026-04-02')].map((change) => researched(change, Date.UTC(2026, 5, 10)).outreach()),
    [{ ...note, whyNow: undefined }, { ...note, whyNow: undefined }],
  );
  // How long a reason stands is judged for that reason and saved with it. Two reasons recorded on the
  // same post of 5 June, one given 14 days and one 90, are shown up to different days.
  const lasting = (days: number, until: string) => (account: any) => void (account.outreach.whyNowBasis = { finding: 'java-8', url: xPost.url, passage: xPost.passage, date: '2026-06-05', days, until });
  const [fast, slow] = [lasting(14, '2026-06-20T00:00:00.000Z'), lasting(90, '2026-09-04T00:00:00.000Z')];
  const shownOn = (change: (account: any) => void, at: number) => researched(change, at).outreach()!.whyNow;
  assert.deepEqual(
    [shownOn(fast, Date.UTC(2026, 5, 19)), shownOn(fast, Date.UTC(2026, 5, 25)), shownOn(slow, Date.UTC(2026, 5, 25)), shownOn(slow, Date.UTC(2026, 8, 4))],
    ['The retirement date is June 30.', undefined, 'The retirement date is June 30.', undefined],
  );
  // Once the research records the finding as resolved, the reason on it is left out, though the moment
  // it was saved to run to is still ahead. Recorded as still open, it is shown as before.
  const stateOf = (state: string) => (account: any) => {
    tied(account);
    account.signals.findings[1].state = state;
  };
  assert.deepEqual(researched(stateOf('resolved'), Date.UTC(2026, 5, 10)).outreach(), { ...note, whyNow: undefined });
  assert.deepEqual(researched(stateOf('open'), Date.UTC(2026, 5, 10)).outreach(), { ...note, whyNow: 'The retirement date is June 30.' });
  // A resolved finding stays a record and does not lead the Signals list, though the research had named
  // it: the queue, which a source dates to that month and which still stands, leads, and the rest keep
  // their order by date.
  const settled = researched((account) => {
    stateOf('resolved')(account);
    account.signals.findings[0].sources = [{ ...talk, date: '2026-06' }];
  }, Date.UTC(2026, 5, 10));
  assert.deepEqual([settled.topKey(), settled.intentKeys(), settled.hasRecord('signals', 'java-8')], ['queue', ['queue', 'java-8', 'agents'], true]);
  // The person recommended need not be the author of a source. Annie wrote none of them.
  const other = researched((account) => void (account.outreach.person = 'annie'));
  assert.equal(other.outreach()!.person, 'annie');
  assert.ok(Object.values(other.evidence).every((source: any) => source.author !== 'annie'));
  // Someone the research never published is not recommended, and nothing stands in for them.
  assert.equal(researched((account) => void (account.outreach.person = 'dorothy')).outreach(), null);
  assert.equal(researched((account) => void delete account.outreach).outreach(), null);
  // The signals about a person are on that person's page too.
  assert.deepEqual(s.signalKeys().filter((k) => s.signals[k].person === 'mae' || s.signals[k].evidence.some((source: string) => s.evidence[source].author === 'mae')), ['java-8']);
  // No account holds a draft, a subject line or a rep to sign one.
  assert.deepEqual([s.account.rep, Object.keys(s.people).some((k) => s.hasDraft(k))], [undefined, false]);
});

test('a second suggestion is for somebody else, and is read on its own by every rule the recommended one is', () => {
  const first = { person: 'mae', text: 'Mae leads engineering and wrote that the last twelve services are the hard ones. Ask how they are staffed.', whyNow: undefined, signals: ['java-8'] };
  // Kept beside the recommended one, in the same shape (`additionalOutreach` in lib/live.ts).
  const saved = { person: 'annie', message: 'Annie runs tool evaluations for the group whose review queue tripled. Ask what a trial would have to show.', whyNow: 'The queue tripled this year.', findings: ['queue', 'gone'], at: '2026-12-07T10:04:56.000Z', runId: 'run-2' };
  const also = { person: 'annie', text: saved.message, whyNow: undefined, signals: ['queue'] };
  const beside = (...changes: ((account: any) => void)[]) => (account: any) => {
    account.additionalOutreach = [structuredClone(saved)];
    for (const change of changes) change(account);
  };
  // A record that keeps none has the one recommendation, as every record did before.
  const legacy = researched();
  assert.deepEqual([legacy.outreaches(), 'additionalOutreach' in legacy.account], [[first], false]);
  assert.deepEqual([m.outreaches(), researched((account) => void (account.additionalOutreach = [])).outreaches()], [[], [first]]);

  // With one kept, the block has both: the recommended one first and unchanged, then the second with its
  // own person, its own note and only the signals the account holds. Each opens its own person's record
  // and its own signals, where the sources are.
  const s = researched(beside());
  assert.deepEqual([s.outreaches(), s.outreach()], [[first, also], first]);
  assert.deepEqual(
    s.outreaches().map((o) => [s.sheetHref({ person: o.person }), o.signals.map((key) => s.sheetHref({ signal: key }))]),
    [[base + '?person=mae', [base + '?signal=java-8']], [base + '?person=annie', [base + '?signal=queue']]],
  );

  // A reason to write now is each one's own, shown while its own basis stands. Here the recommended one's
  // was judged good for 90 days and the second's for 14, on sources of the same day.
  const [june30, queued] = ['The retirement date is June 30.', 'The queue tripled this year.'];
  const timed = beside((account) => {
    account.outreach.whyNowBasis = { finding: 'java-8', url: xPost.url, passage: xPost.passage, date: '2026-06-05', days: 90, until: '2026-09-04T00:00:00.000Z' };
    account.additionalOutreach[0].whyNowBasis = { finding: 'queue', url: talk.url, passage: talk.passage, date: '2026-06-05', days: 14, until: '2026-06-20T00:00:00.000Z' };
  });
  const reasons = (change: (account: any) => void, at: number) => researched(change, at).outreaches().map((o) => o.whyNow);
  assert.deepEqual(
    [reasons(timed, Date.UTC(2026, 5, 19)), reasons(timed, Date.UTC(2026, 5, 25)), reasons(timed, Date.UTC(2026, 8, 4))],
    [[june30, queued], [june30, undefined], [undefined, undefined]],
  );
  // The finding the second rests on is recorded as resolved: its reason is left out and the other's is not.
  const resolved = beside(timed, (account) => void (account.signals.findings[0].state = 'resolved'));
  assert.deepEqual(reasons(resolved, Date.UTC(2026, 5, 19)), [june30, undefined]);

  // Authorship is judged for each. Mae's post is held on a provider's profile alone, so the finding that
  // cites it is withheld and so is whichever suggestion rests on it. The other is drawn as it was: here
  // the second alone, and then, with the findings changed over, the recommended one alone.
  const candidate = (account: any) => void (account.x = { handles: [{ handle: 'maej', owner: 'person', person: 'Mae Jemison', evidence: { kind: 'profile', provider: 'Crustdata, through Deepline', person: 'mae' }, verifiedAt: '2026-12-01T09:00:00.000Z', runId: 'run-1' }], searches: [] });
  const withheld = researched(beside(candidate));
  assert.deepEqual([withheld.outreach(), withheld.outreaches()], [null, [also]]);
  const swapped = researched(beside(candidate, (account) => {
    account.outreach.findings = ['queue'];
    account.additionalOutreach[0].findings = ['java-8'];
  }));
  assert.deepEqual(swapped.outreaches(), [{ ...first, signals: ['queue'] }]);

  // The second is somebody the research published, and never the recommended person again. The first
  // entry that is such a person is the one shown, and an entry that is not a suggestion is passed over.
  const listOf = (...entries: any[]) => researched((account) => void (account.additionalOutreach = entries)).outreaches().map((o) => o.person);
  assert.deepEqual(
    [listOf({ ...saved, person: 'dorothy' }), listOf({ ...saved, person: 'mae' }), listOf(null, { ...saved, person: 'dorothy' }, { ...saved, person: 'mae' }, saved)],
    [['mae'], ['mae'], ['mae', 'annie']],
  );
  // An entry saved with no findings is shown with no signals under it, and breaks nothing.
  const bare = researched((account) => void (account.additionalOutreach = [{ person: 'annie', message: 'Ask Annie.', at: saved.at, runId: 'run-2' }]));
  assert.deepEqual(bare.outreaches()[1], { person: 'annie', text: 'Ask Annie.', whyNow: undefined, signals: [] });
});

test('an account shows as many recommendations as it holds, up to five, the recommended one first and the rest in the order they were ranked', () => {
  // The agent keeps the others beside the recommended one, strongest first, in the shape it saves that
  // one in (recommendOutreachOptions in apps/agent/lib/signals.ts).
  const advice = (key: string, finding: string, over: object = {}) => ({ person: key, message: `Ask ${key} what the work on ${finding} is holding up.`, findings: [finding], at: '2026-12-07T10:04:56.000Z', runId: 'run-2', ...over });
  const beside = (...entries: any[]) => (account: any) => {
    for (const key of ['grace', 'katherine', 'mary', 'evelyn', 'jean']) account.people[key] = person(key, key[0].toUpperCase() + key.slice(1) + ' Example', 'Staff Engineer');
    account.additionalOutreach = entries;
  };
  const shownFor = (...changes: ((account: any) => void)[]) => researched((account) => void changes.forEach((change) => change(account))).outreaches().map((o) => o.person);

  // One, two and four, as accounts hold them today. Each shows what it holds and nothing is added.
  assert.deepEqual(
    [researched().outreaches().map((o) => o.person), shownFor(beside(advice('annie', 'queue'))), shownFor(beside(advice('annie', 'queue'), advice('grace', 'agents'), advice('katherine', 'java-8')))],
    [['mae'], ['mae', 'annie'], ['mae', 'annie', 'grace', 'katherine']],
  );
  // Five at the most. A record that holds more shows its first five, in the order saved.
  const six = ['annie', 'grace', 'katherine', 'mary', 'evelyn', 'jean'].map((key, i) => advice(key, ['queue', 'agents', 'java-8'][i % 3]));
  assert.deepEqual(shownFor(beside(...six)), ['mae', 'annie', 'grace', 'katherine', 'mary']);
  // Each keeps its own note and its own signals, and opens its own person and its own sources.
  const s = researched(beside(...six));
  assert.deepEqual(
    s.outreaches().slice(1).map((o) => [o.text, o.whyNow, o.signals, s.sheetHref({ person: o.person }), o.signals.map((key) => s.sheetHref({ signal: key }))]),
    [
      ['Ask annie what the work on queue is holding up.', undefined, ['queue'], base + '?person=annie', [base + '?signal=queue']],
      ['Ask grace what the work on agents is holding up.', undefined, ['agents'], base + '?person=grace', [base + '?signal=agents']],
      ['Ask katherine what the work on java-8 is holding up.', undefined, ['java-8'], base + '?person=katherine', [base + '?signal=java-8']],
      ['Ask mary what the work on queue is holding up.', undefined, ['queue'], base + '?person=mary', [base + '?signal=queue']],
    ],
  );
  // The recommended one is the record's own and leads whatever is kept beside it.
  assert.deepEqual([s.outreach()!.person, s.outreaches()[0]], ['mae', s.outreach()]);

  // One person has one recommendation, settled on the record as the agent settles it: the recommended
  // one for its person, and otherwise the first kept for theirs. A later entry for the same person is
  // never shown, also when the one that counts is withheld, so the page never offers a draft the agent
  // would write from different advice.
  assert.deepEqual(shownFor(beside(advice('mae', 'queue'), advice('annie', 'queue'), advice('annie', 'agents'), advice('grace', 'agents'))), ['mae', 'annie', 'grace']);
  const lapsed = (account: any) => void (account.signals.retired = [{ id: 'old', retired: { at: '2026-12-08T09:00:00.000Z', runId: 'run-3', reason: 'Ordinary work that changes nothing a rep would do.' } }]);
  assert.deepEqual(shownFor(beside(advice('annie', 'old'), advice('annie', 'queue'), advice('grace', 'agents')), lapsed), ['mae', 'grace']);
  const firstLapsed = (account: any) => void (account.outreach.findings = ['old']);
  assert.deepEqual(shownFor(beside(advice('mae', 'queue'), advice('annie', 'queue')), lapsed, firstLapsed), ['annie']);
  // Someone the research never published has none, and takes nobody's place among the five.
  assert.deepEqual(shownFor(beside(advice('dorothy', 'queue'), ...six)), ['mae', 'annie', 'grace', 'katherine', 'mary']);
});

test('several recommendations are one block stepped by hand, and one or none has no pager', () => {
  const read = (...parts: string[]) => readFileSync(resolve(import.meta.dirname, '..', ...parts), 'utf8');
  const [client, records, overview, css] = [read('components', 'outreach-client.tsx'), read('components', 'records.tsx'), read('app', '[account]', '(account)', 'page.tsx'), read('app', 'outreach.css')];
  const deck = client.slice(client.indexOf('One recommendation at a time'));
  assert.ok(deck.length > 0 && deck.length < client.length);

  // One recommendation is drawn as it always was, with no frame round it, and the pager draws nothing
  // for fewer than two. None is the line that says so.
  assert.match(records, /if \(!shown\.length\) return <p className="blank">/);
  assert.match(records, /if \(shown\.length === 1\) return <Suggested o=\{shown\[0\]\} selected=\{selected\} \/>;/);
  assert.match(deck, /if \(!deck \|\| deck\.people\.length < 2\) return null;/);
  // The overview's block is the same panel, with the pager in its header.
  assert.match(overview, /<OutreachBlock selected=\{mark\('person'\)\}>\s*<Panel title="Recommended outreach" kind="mail" action=\{<OutreachPager \/>\}>\s*<Outreach selected=\{mark\('person'\)\} \/>\s*<\/Panel>\s*<\/OutreachBlock>/);

  // Stepped by hand: nothing turns it on a timer.
  assert.doesNotMatch(deck, /setInterval|setTimeout|requestAnimationFrame|autoplay/i);
  // Two named buttons that say which block they move. At the end of the list an arrow keeps its place in
  // the tab order and says it is unavailable, so the keyboard never loses its focus to a disabled control.
  assert.match(deck, /const label = by < 0 \? 'Previous recommendation' : 'Next recommendation';/);
  assert.match(deck, /<button type="button" [^>]*aria-label=\{label\}[^>]*aria-controls=\{id\} aria-disabled=\{off \|\| undefined\}/);
  assert.doesNotMatch(deck, /\sdisabled[=\s>]/);
  // Each recommendation is named by its person and its place, the ones not showing are out of reach, and
  // a step is said to a screen reader.
  assert.match(deck, /role="group" aria-roledescription="carousel" aria-label="Recommended outreach"/);
  assert.match(deck, /role="group" aria-roledescription="slide" aria-label=\{deck\.people\[at\]\.name \+ ', ' \+ deckPlace\(at, deck\.people\.length\)\} inert=\{at !== deck\.index\}/);
  assert.match(deck, /<span className="sr" role="status">\s*\{said\}\s*<\/span>/);
  assert.match(css, /\.outreach-slide\[inert\] \{\s*visibility: hidden;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[^@]*\.outreach-slide \{\s*transition: none;/);
  // The block follows the person whose record is open, and which one shows is kept by person.
  assert.match(deck, /const opened = selected && keys\.includes\(selected\) \? selected : undefined;/);
  assert.match(deck, /const index = deckStart\(keys, shown\);/);

  // Nothing ranks or heads them in words, and the popup is asked for the person each one is for.
  assert.doesNotMatch(records + client, /Also consider/);
  assert.match(records, /const who = \{ person: o\.person, name: p\.name as string, title: p\.title as string, portrait: <Portrait k=\{o\.person\} \/> \};/);
  // What the popup sends is what these say, and nothing else (lib/outreach-deck.ts). A request for a
  // recommendation names the person it is for and no more, as it always did. One made from a signal
  // names that signal beside the person, and only then.
  assert.deepEqual(draftAsk('mae'), { person: 'mae' });
  assert.deepEqual(Object.keys(draftAsk('mae')), ['person']);
  assert.equal(draftReadHref(base + '/outreach', 'mae'), base + '/outreach?person=mae');
  assert.deepEqual(draftAsk('mae', 'java-8'), { person: 'mae', signal: 'java-8' });
  assert.equal(draftReadHref(base + '/outreach', 'mae jemison', 'java 8'), base + '/outreach?person=mae%20jemison&signal=java%208');
  // An answer for a recommendation is taken as it comes. One for a signal has to say it is for that signal.
  assert.deepEqual([draftAnswers({ person: 'mae' }), draftAnswers({ person: 'mae', signal: 'java-8' }, 'java-8'), draftAnswers({ person: 'mae' }, 'java-8'), draftAnswers({ person: 'mae', signal: 'queue' }, 'java-8'), draftAnswers(null), draftAnswers(null, 'java-8')], [true, true, false, false, false, false]);
  // The popup builds neither by hand.
  for (const helper of ['draftAsk', 'draftReadHref', 'draftAnswers']) assert.ok(client.includes(helper + '('), helper);
});

test('a suggestion written from a finding the research has since retired is not drawn, for the recommended one or the second, and one that cites nothing still is', () => {
  const first = { person: 'mae', text: 'Mae leads engineering and wrote that the last twelve services are the hard ones. Ask how they are staffed.', whyNow: undefined, signals: ['java-8'] };
  const second = (over: object = {}) => ({ person: 'annie', message: 'Annie runs tool evaluations for the group whose review queue tripled. Ask what a trial would have to show.', findings: ['queue'], at: '2026-12-07T10:04:56.000Z', runId: 'run-2', ...over });
  const also = { person: 'annie', text: second().message, whyNow: undefined, signals: ['queue'] };
  const beside = (advice: object) => (account: any) => void (account.additionalOutreach = [advice]);
  // The record as the agent leaves it when the research retires a finding (apps/agent/lib/signals.ts): the
  // finding is moved whole from the published ones to `retired`, with why. No recommendation is rewritten.
  const retire = (...ids: string[]) => (account: any) => {
    for (const id of ids) {
      const [gone] = account.signals.findings.splice(account.signals.findings.findIndex((finding: any) => finding.id === id), 1);
      account.signals.retired = [...(account.signals.retired ?? []), { ...gone, retired: { at: '2026-12-08T09:00:00.000Z', runId: 'run-3', reason: 'Ordinary work that changes nothing a rep would do.' } }];
    }
  };
  // Read on 19 June 2026, while a reason recorded on a post of 5 June still stands.
  const JUNE = Date.UTC(2026, 5, 19);
  const drawn = (...changes: ((account: any) => void)[]) => researched((account) => void changes.forEach((change) => change(account)), JUNE);
  assert.deepEqual(drawn(beside(second())).outreaches(), [first, also]);

  // The finding only the second rests on is retired. The second is not drawn, the signal is off the page,
  // and the recommended one, which never cited it, is drawn exactly as it was.
  const queueGone = drawn(beside(second()), retire('queue'));
  assert.deepEqual([queueGone.outreaches(), queueGone.outreach(), queueGone.signalKeys().includes('queue')], [[first], first, false]);
  // Mixed support: the second cites the retired finding and one that is still published. Its note was
  // written from both, so it is not drawn with the one link it has left.
  const mixed = second({ findings: ['queue', 'java-8'] });
  assert.deepEqual([drawn(beside(mixed)).outreaches(), drawn(beside(mixed), retire('queue')).outreaches()], [[first, { ...also, signals: ['queue', 'java-8'] }], [first]]);
  // The other way round: the recommended one's finding is retired and the second's is not. The second is
  // drawn alone, as it is when the recommended one is withheld for any other reason.
  const javaGone = drawn(beside(second()), retire('java-8'));
  assert.deepEqual([javaGone.outreach(), javaGone.outreaches()], [null, [also]]);

  // No reason to write now outlives the finding it was recorded on. Here both have one that still stands
  // by its own day. With every finding retired, neither suggestion is drawn, so neither reason is.
  const [june30, queued] = ['The retirement date is June 30.', 'The queue tripled this year.'];
  const timed = (account: any) => void (account.outreach.whyNowBasis = { finding: 'java-8', url: xPost.url, passage: xPost.passage, date: '2026-06-05', days: 90, until: '2026-09-04T00:00:00.000Z' });
  const queuedOn = { finding: 'queue', url: talk.url, passage: talk.passage, date: '2026-06-05', days: 14, until: '2026-06-20T00:00:00.000Z' };
  const reasoned = second({ whyNow: queued, whyNowBasis: queuedOn });
  assert.deepEqual(drawn(timed, beside(reasoned)).outreaches().map((o) => o.whyNow), [june30, queued]);
  const nothingLeft = drawn(timed, beside(reasoned), retire('queue', 'java-8', 'agents'));
  assert.deepEqual([nothingLeft.outreaches(), nothingLeft.outreach(), nothingLeft.signalKeys()], [[], null, []]);
  // A reason counts as support too: a suggestion that lists no finding and rests its reason on a retired
  // one is not drawn either.
  const reasonOnly = second({ findings: [], whyNow: queued, whyNowBasis: queuedOn });
  assert.deepEqual([drawn(beside(reasonOnly)).outreaches()[1], drawn(beside(reasonOnly), retire('queue')).outreaches()], [{ ...also, whyNow: queued, signals: [] }, [first]]);

  // A suggestion that cites nothing was written without a finding, so nothing retired can take it down.
  const bare = { person: 'annie', message: 'Ask Annie.', at: '2026-12-07T10:04:56.000Z', runId: 'run-2' };
  assert.deepEqual(drawn(beside(bare), retire('queue', 'java-8', 'agents')).outreaches(), [{ person: 'annie', text: 'Ask Annie.', whyNow: undefined, signals: [] }]);
  // And one whose finding is published again is drawn again: only a finding that is retired and not
  // published counts, and an id the record holds nowhere, as the recommended one cites, never did.
  const backAgain = (account: any) => void (account.signals.retired = [{ id: 'queue', retired: { at: '2026-12-08T09:00:00.000Z', runId: 'run-3', reason: 'Retired, and then published again.' } }]);
  assert.deepEqual(drawn(beside(second()), backAgain).outreaches(), [first, also]);
});

test('a recommendation draws the posts saved with it, each opening the post, and only while they stand as that person’s own', () => {
  // The record as the agent saves it (apps/agent/lib/store.ts): each linked post whole, from the agent's
  // own verified copy, and the handle it is on held for its author. This record keeps no post for
  // anybody's page, and no finding cites any of these: they are on the recommendation and nowhere else.
  const MAE = { name: 'Mae Jemison', key: 'mae' };
  const ANNIE = { name: 'Annie Easley', key: 'annie' };
  const linked = (handle: string, id: string, date: string, passage: string, author: object) => ({ url: `https://x.com/${handle}/status/${id}`, canonical: `x.com/${handle}/status/${id}`, date, passage, author });
  const weighing = linked('maej', '41', '2026-12-03', 'Thinking about how much of our build tooling we could move without being locked in.', MAE);
  const traced = linked('maej', '42', '2026-10-31', 'We write every rollout trace to the warehouse now, so anyone can query what a deploy did.', MAE);
  const annies = linked('anniee', '51', '2026-12-01', 'We are trialling two review tools side by side this month.', ANNIE);
  const held = (handle: string, who: string, evidence: object) => ({ handle, owner: 'person', person: who, evidence, verifiedAt: '2026-12-01T09:00:00.000Z', runId: 'run-1' });
  const page = (who: string, handle: string) => ({ kind: 'page', url: 'https://northwind.example/team', tie: 'card', shown: `${who} → x.com/${handle}` });
  const both = [held('maej', 'Mae Jemison', page('Mae Jemison', 'maej')), held('anniee', 'Annie Easley', page('Annie Easley', 'anniee'))];
  // The recommendation rests on the talk, which is nobody's post, so only the linked posts are in question.
  const holds = (posts: unknown, handles: object[] = both) => (account: any) => {
    account.x = { handles, searches: [] };
    account.outreach.findings = ['queue'];
    account.outreach.posts = posts;
  };
  const note = { person: 'mae', text: 'Mae leads engineering and wrote that the last twelve services are the hard ones. Ask how they are staffed.', whyNow: undefined, signals: ['queue'] };
  const shown = (post: { url: string; passage: string }, handle: string | undefined, date: string) => ({ url: post.url, on: 'x', handle, date, when: undefined, quote: post.passage });

  // Two posts of hers, in the order saved: where each was posted, the day, her own words, and the address
  // it opens. Nothing is looked up for them: the account holds neither as a source or a kept post.
  const s = researched(holds([weighing, traced]));
  assert.deepEqual(s.outreach(), { ...note, posts: [shown(weighing, '@maej', '3 Dec 2026'), shown(traced, '@maej', '31 Oct 2026')] });
  assert.deepEqual([s.account.live.domain, Object.values(s.evidence).some((source: any) => String(source.path).startsWith('x.com/maej/status/4')), s.heldPosts.length], ['northwind.example', false, 1]);
  // A record that links none has no such part, and the note, its signals and its person are what they were.
  assert.deepEqual([researched(holds(undefined)).outreach(), researched(holds([])).outreach()], [note, note]);
  // An address that names no account stands on any handle held for her, and is drawn with no account.
  const unnamed = { ...weighing, url: 'https://x.com/i/status/41', canonical: 'x.com/i/status/41' };
  assert.deepEqual(researched(holds([unnamed])).outreach(), { ...note, posts: [shown(unnamed, undefined, '3 Dec 2026')] });
  // Only an https address is made a link, and only words are drawn. The note stands without the rest.
  assert.deepEqual(researched(holds([{ ...weighing, url: 'javascript:void(0)' }, { ...traced, passage: '' }])).outreach(), note);

  // Whose words a linked post is, is read on the day by the agent's own rule. The note was written from
  // the post, so when it does not stand as hers the recommendation is not drawn at all: while @maej is
  // hers only on a provider's profile, when the record holds no handle for her, when it holds that handle
  // for somebody else, and when the post saved with it is a colleague's or is no post at all.
  const candidate = held('maej', 'Mae Jemison', { kind: 'profile', provider: 'A provider', person: 'mae' });
  const anothers = held('maej', 'Annie Easley', page('Annie Easley', 'maej'));
  assert.deepEqual(
    [holds([weighing], [candidate]), holds([weighing], []), holds([weighing], [anothers]), holds([annies]), holds([weighing, null]), holds([{ url: weighing.url, canonical: weighing.canonical, date: weighing.date }])].map((change) => researched(change).outreach()),
    [null, null, null, null, null, null],
  );
  // The same recommendation with no post linked is drawn through all of it, and with the page's tie back
  // the saved one is drawn again as it was, link and all.
  assert.deepEqual([researched(holds(undefined, [candidate])).outreach(), researched(holds(undefined, [])).outreach(), researched(holds([weighing], [both[0]])).outreach()], [note, note, { ...note, posts: [shown(weighing, '@maej', '3 Dec 2026')] }]);
  // The person the people list marks follows what is drawn: withheld, the buying-group pass’s contact stands.
  const ranked = (posts: unknown, handles?: object[]) => (account: any) => {
    holds(posts, handles)(account);
    account.outreach.ranking = { compared: [], basis: 'research' };
  };
  assert.deepEqual([researched(ranked([weighing])).buyingGroup[0], researched(ranked([weighing], [candidate])).buyingGroup[0]], ['mae', 'annie']);

  // Another recommendation draws its own person's posts by the same rule. One that links the first
  // person's post as its own is not drawn, and the first is drawn as it was.
  const beside = (posts: unknown) =>
    researched((account) => {
      holds([weighing])(account);
      account.additionalOutreach = [{ person: 'annie', message: 'Annie runs tool evaluations. Ask what the side-by-side trial has to show.', findings: [], posts, at: '2026-12-07T10:04:56.000Z', runId: 'run-2' }];
    });
  assert.deepEqual(beside([annies]).outreaches().map((o) => [o.person, o.posts?.map((post) => post.url)]), [['mae', [weighing.url]], ['annie', [annies.url]]]);
  assert.deepEqual(beside([annies]).outreaches()[1], { person: 'annie', text: 'Annie runs tool evaluations. Ask what the side-by-side trial has to show.', whyNow: undefined, signals: [], posts: [shown(annies, '@anniee', '1 Dec 2026')] });
  assert.deepEqual(beside([weighing]).outreaches().map((o) => o.person), ['mae']);
});

test('a signal or a tool that rests on a post attributed on a provider’s profile alone is not drawn, and is drawn again once a public page confirms the handle', () => {
  // The agent's record of whose an X handle is, as it saves one (apps/agent/lib/x-signals.ts). Mae's post
  // is on @maej, which the record ties to her.
  const holding = (evidence: object) => (account: any) => void (account.x = { handles: [{ handle: 'maej', owner: 'person', person: 'Mae Jemison', evidence, verifiedAt: '2026-12-01T09:00:00.000Z', runId: 'run-1' }], searches: [] });
  const drawn = (change: (account: any) => void) => {
    const model = researched(change);
    return { signals: model.signalKeys().sort(), post: Object.values(model.evidence).some((source: any) => source.path === xPost.canonical), outreach: model.outreach(), cloudTrial: model.hasRecord('tools', 'cloud-agent--platform'), editor: model.hasRecord('tools', 'cursor-like--company-wide') };
  };
  const everything = ['agents', 'java-8', 'queue'];
  // With no word on the handle the record is drawn as it always was, and so it is when a page of the
  // company's own site, or an independent public page, ties the handle to her.
  const note = { person: 'mae', text: 'Mae leads engineering and wrote that the last twelve services are the hard ones. Ask how they are staffed.', whyNow: undefined, signals: ['java-8'] };
  for (const change of [() => {}, holding({ kind: 'page', url: 'https://northwind.example/team', tie: 'card', shown: 'Mae Jemison → x.com/maej' }), holding({ kind: 'anchor', url: 'https://github.com/maej', anchor: 'GitHub profile', shown: 'Mae Jemison gives x.com/maej as their X account.', person: 'mae' }), holding(maeTied)]) {
    const page = drawn(change);
    assert.deepEqual([page.signals, page.post, page.outreach, page.cloudTrial, page.editor], [everything, true, note, true, true]);
  }
  // Held only because a provider's profile states it, the handle is a candidate. The finding that cites
  // her post as her own words is left out whole, though it also cites the company's page, and so are the
  // tool that rests on the post and the recommendation that rests on the finding. Nothing of the post is
  // on the page. What rests on other sources is drawn as before.
  // The same goes for a handle a profile lookup tied to her when the tie does not hold: saved with less
  // than a tie carries, with a caution in its answer, or withdrawn by the lookup's later answer.
  for (const evidence of [
    { kind: 'profile', provider: 'Crustdata, through Deepline', person: 'mae' },
    { kind: 'anchor', url: 'https://www.linkedin.com/in/mae', anchor: 'provider profile', shown: 'Crustdata, through Deepline states this handle on its profile of Mae Jemison.', person: 'mae' },
    { kind: 'lookup', person: 'mae', linkedinUrl: 'https://www.linkedin.com/in/mae' },
    { kind: 'lookup' },
    { ...maeTied, match: { ...maeTied.match, flags: ['employer_conflict'] } },
    { ...maeTied, match: { ...maeTied.match, candidates: 2 } },
    { ...maeTied, withdrawn: { at: '2026-12-08T10:00:00.000Z', runId: 'run-3', why: 'answer_changed' } },
  ]) {
    const page = drawn(holding(evidence));
    assert.deepEqual([page.signals, page.post, page.outreach, page.cloudTrial, page.editor], [['agents', 'queue'], false, null, false, true], JSON.stringify(evidence));
  }
  // And for a tie to her as the record no longer has her. With her LinkedIn address changed, what was
  // read as her own words on the handle is not drawn, and it is drawn again when the two agree.
  const moved = drawn((account) => {
    holding(maeTied)(account);
    account.people.mae.linkedinUrl = 'https://www.linkedin.com/in/mae-2';
  });
  assert.deepEqual([moved.signals, moved.post, moved.outreach], [['agents', 'queue'], false, null]);
});

test('the signal that leads is read on the day the page is: a named one that has run out of days gives way to one that still stands, and when none stands none is marked', () => {
  // The same saved record, opened on later days with nothing researched in between. The agent saved with
  // each finding the moment it stops standing: the one it named, judged worth raising for a week, on
  // 13 June, and the review queue, judged worth 90 days, on 4 September. The third rests on a file that
  // states no date, so nothing was saved with it and it stands at no time.
  const ends = (account: any) => {
    account.signals.findings[1].currentUntil = '2026-06-13T00:00:00.000Z';
    account.signals.findings[0].currentUntil = '2026-09-04T00:00:00.000Z';
  };
  const seen = (now: number, change: (account: any) => void = ends) => {
    const page = researched(change, now);
    return [page.topKey(), page.intentKeys(), page.account.noTopSignal];
  };
  // On 10 June the finding the research named leads and carries the top tag.
  assert.deepEqual(seen(Date.UTC(2026, 5, 10)), ['java-8', ['java-8', 'queue', 'agents'], undefined]);
  // On 15 July its days are over. The queue still stands, so it leads in its place by itself. The finding
  // that led is still listed, by its date, and still opens with its sources.
  assert.deepEqual(seen(Date.UTC(2026, 6, 15)), ['queue', ['queue', 'java-8', 'agents'], undefined]);
  const july = researched(ends, Date.UTC(2026, 6, 15));
  assert.deepEqual([july.hasRecord('signals', 'java-8'), july.outreach()!.signals, july.signals['java-8'].evidence.length], [true, ['java-8'], 2]);
  // On 1 October the queue's days are over too, and the undated one never stood. Nothing leads: no row is
  // the top signal, and all are listed by date, the latest first. The same when every finding is resolved.
  assert.deepEqual(seen(Date.UTC(2026, 9, 1)), [undefined, ['java-8', 'queue', 'agents'], true]);
  const allResolved = (account: any) => void account.signals.findings.forEach((finding: any) => (finding.state = 'resolved'));
  assert.deepEqual(seen(Date.UTC(2026, 5, 10), allResolved), [undefined, ['java-8', 'queue', 'agents'], true]);
  // The moment is compared to the instant: the named finding leads until 13 June begins, and not from then.
  assert.deepEqual([seen(Date.UTC(2026, 5, 12, 23, 59))[0], seen(Date.UTC(2026, 5, 13))[0]], ['java-8', 'queue']);
  // An account with no signals has nothing to lead, and says nothing about that.
  assert.equal(researched((account) => void (account.signals.findings = []), Date.UTC(2026, 5, 10)).account.noTopSignal, undefined);
});

test('an account saved before any end was kept with its findings is read by their own sources’ dates: its sourced lead holds today and gives up the top slot later, with nothing researched', () => {
  // The record as accounts were saved before: three findings with no `state`, no `usefulDays` and no
  // `currentUntil`. Here the one the research named rests on a post of 5 June 2026 and a page of 2 April,
  // and carries no day of its own. The second rests on a talk dated only to its year, the third on a file
  // that states no date. The record is opened on 10 June, forty days on, and a hundred days on.
  const TODAY = Date.UTC(2026, 5, 10);
  const days = (n: number) => TODAY + n * 864e5;
  const sourced = (account: any) => void delete account.signals.findings[1].date;
  const seen = (now: number, change: (account: any) => void = sourced) => {
    const page = researched(change, now);
    return [page.topKey(), page.intentKeys(), page.account.noTopSignal];
  };
  // Today the named finding leads, on its own source: a post five days old, under the thirty days that
  // stand when nobody judged otherwise.
  assert.deepEqual(seen(TODAY), ['java-8', ['java-8', 'queue', 'agents'], undefined]);
  // Those thirty days run from the end of 5 June to the start of 6 July, and the lead with them.
  assert.deepEqual([seen(Date.UTC(2026, 6, 5, 23, 59))[0], seen(Date.UTC(2026, 6, 6))[0]], ['java-8', undefined]);
  // Forty days on and a hundred days on, nothing leads. No row carries the top tag and the list is by
  // date. The other two never stood: a year alone does not say when in it, and no date says nothing.
  assert.deepEqual([seen(days(40)), seen(days(100))], [[undefined, ['java-8', 'queue', 'agents'], true], [undefined, ['java-8', 'queue', 'agents'], true]]);
  // What it found is all still there to open: the record, its sources, and the recommendation's link to it.
  const later = researched(sourced, days(40));
  assert.deepEqual([later.hasRecord('signals', 'java-8'), later.signals['java-8'].evidence.length, later.outreach()!.signals, later.signalKeys().length], [true, 2, ['java-8'], 3]);
  // The day the record was read, confirmed or refreshed is not asked. Stamped the day before, the same
  // sources are as old as they were, and nothing leads.
  const reread = (account: any) => {
    sourced(account);
    account.updatedAt = '2026-07-19T10:00:00.000Z';
    for (const finding of account.signals.findings) {
      Object.assign(finding, { recordedAt: '2026-07-19T10:00:00.000Z', confirmedAt: '2026-07-19T10:00:00.000Z' });
      for (const source of finding.sources) source.readAt = '2026-07-19T10:00:00.000Z';
    }
  };
  assert.deepEqual(seen(days(40), reread), [undefined, ['java-8', 'queue', 'agents'], true]);
  // A date is the period it names and no finer. Dated only to the month, the same sources count from the
  // end of June, so the lead holds through July and not into August.
  const toTheMonth = (account: any) => {
    sourced(account);
    account.signals.findings[1].sources = [{ ...blog, date: '2026-05' }, { ...xPost, date: '2026-06' }];
  };
  assert.deepEqual([seen(days(40), toTheMonth)[0], seen(Date.UTC(2026, 6, 30, 23), toTheMonth)[0], seen(Date.UTC(2026, 6, 31), toTheMonth)[0]], ['java-8', 'java-8', undefined]);

  // A day a source's own passage states. As saved, this finding carries June 30, and its page says “by
  // June 30”: it stands until that day is over and no longer, though its latest source is younger than
  // thirty days then. With only the page of 2 April behind it, the same stated day still holds it up.
  const asSaved = () => {};
  assert.deepEqual([seen(Date.UTC(2026, 5, 30, 23), asSaved)[0], seen(Date.UTC(2026, 6, 1), asSaved)[0]], ['java-8', undefined]);
  const pageOnly = (account: any) => void (account.signals.findings[1].sources = [blog]);
  assert.deepEqual([seen(TODAY, pageOnly)[0], seen(Date.UTC(2026, 6, 1), pageOnly)[0]], ['java-8', undefined]);
  // A day no passage states is somebody's word and holds nothing up: the finding is read by its sources.
  const unstated = (account: any) => void (account.signals.findings[1].date = '2026-08-31');
  assert.deepEqual([seen(TODAY, unstated)[0], seen(days(40), unstated)[0]], ['java-8', undefined]);
});

test('a section that was researched and is empty says why, and only work in flight reads as that', () => {
  const none = (change: (account: any) => void) =>
    researched((account) => {
      Object.assign(account.signals, { findings: [], tools: [], top: undefined });
      delete account.outreach;
      change(account);
    });
  const settled = none(() => {});
  assert.deepEqual([settled.account.emptySignals, settled.account.emptyTools, settled.account.emptyOutreach], ['No signals found in public sources.', 'No agentic tool found in public sources.', 'No recommendation yet.']);
  assert.deepEqual([settled.intentKeys(), settled.confirmedTools(), settled.unsupported('intent'), settled.categories.length], [[], [], undefined, 4]);
  // While the run is open and the research has not recorded its outcome, it is reading.
  const reading = none((account) => {
    account.signals.status = 'pending';
    account.run = { ...account.run, status: 'running', finishedAt: undefined, updatedAt: new Date().toISOString() };
  });
  assert.deepEqual([reading.account.emptySignals, reading.account.emptyTools, reading.account.emptyOutreach], ['Reading public sources.', 'Reading public sources.', 'Research is still running.']);
  // Left pending by a run that has ended, it is not reading. Research that stopped says what happened.
  assert.equal(none((account) => void (account.signals.status = 'pending')).account.emptySignals, 'No signals found in public sources.');
  const stopped = none((account) => Object.assign(account.signals, { status: 'error', detail: 'The run stopped before the signals research finished.' }));
  assert.equal(stopped.account.emptySignals, 'The run stopped before the signals research finished.');
  // A record no run researched signals for keeps saying they are not collected.
  assert.deepEqual([m.account.emptySignals, m.account.emptyTools, m.unsupported('intent')], [undefined, undefined, 'Not collected yet.']);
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
  // The index's own function and seniority band and tag each position. An investor shows the position held here.
  const cards = chart.groups.flatMap((entry: any) => entry.bands.flatMap((band: any) => band.cards.map((card: any) => [band.label, card.name, card.tag, card.title])));
  assert.deepEqual(cards, [
    ['Engineering', 'Mae Jemison', 'Vice President', 'VP of Engineering'],
    ['Engineering', 'Annie Easley', 'Director', 'Head of Developer Productivity'],
    ['Operations', 'Rex Walls', 'Senior', 'Maintenance Contractor'],
    ['Main position elsewhere', 'Ida Rhodes', 'Affiliated', 'Investor here · General Partner'],
    ['Index match only', 'Joe Bloggs', 'Unconfirmed', 'Operations Lead'],
  ]);
  // The overview's preview is the corroborated staff only. Nobody listed by the index alone is in it.
  assert.deepEqual(chart.preview.map((band: any) => [band.label, band.cards.map((card: any) => card.name)]), [['Engineering', ['Mae Jemison']]]);
  // Nothing is narrated beside the chart: no line on what the rows are or where they came from, and no
  // caption under a group's name. A whole list has no count to give either.
  assert.deepEqual([chart.previewMeta, chart.note, chart.meta, chart.groups.filter((entry: any) => entry.meta)], [undefined, undefined, undefined, []]);
  // A list that is not whole says how many of the provider's count it shows, and nothing more.
  assert.equal(changed(list, (a) => (a.orgChart.totalReported = 40)).account.org.note, '5 of 40 people');
  assert.equal(changed(list, (a) => Object.assign(a.orgChart, { totalReported: undefined, truncated: true })).account.org.note, 'First 5 people');
  // Each published person says where they stand in a few words. No department or tier is given.
  const rows = (key: string) => Object.fromEntries(listed.people[key].rows.map((row: any) => [row.label, row.value]));
  assert.deepEqual([rows('mae').Employment, rows('mae').Function, rows('annie').Employment], ['On the staff, corroborated', 'Engineering · Vice President', 'Listed by the people index, not corroborated']);
  assert.deepEqual(listed.people.mae.rows.find((row: any) => row.label === 'Employment'), { label: 'Employment', value: 'On the staff, corroborated' });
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
  // With nobody corroborated, the overview shows the buying group by title.
  const none = structuredClone(list);
  none.people.mae.foundBy = [];
  const preview = createModel(fromLive(none)).account.org;
  assert.deepEqual(preview.preview.flatMap((band: any) => band.cards.map((card: any) => card.name)).sort(), ['Annie Easley', 'Mae Jemison']);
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
  assert.equal(affiliations.count, 3);
  // A published person on a contract says so in their own record, in those words and no more.
  assert.deepEqual(shown.people.mae.rows.find((row: any) => row.label === 'Employment'), { label: 'Employment', value: 'Contract or freelance, not on the staff' });
  // Only the stated type decides. The same title on a full-time position stays staff, and a title is never read.
  const fullTime = structuredClone(saved);
  fullTime.orgChart.rows[0].employment.employmentType = 'Full-time';
  assert.deepEqual(groupsOf(createModel(fromLive(fullTime))).Staff, ['Mae Jemison']);
  const titled = structuredClone(list);
  titled.orgChart.rows[0].title = 'Contract Manager';
  assert.deepEqual(groupsOf(createModel(fromLive(titled))).Staff, ['Mae Jemison']);
});

test('the overview is the sample’s for every account, with no summary of its own', () => {
  // No account carries a summary block or a note for the foot of its overview. The overview draws the
  // same blocks for all of them: Signals and Agentic tools beside the recommended outreach, then the buying
  // group and the org chart.
  assert.deepEqual([listed.account.brief, listed.account.notCollected, m.account.brief, m.account.notCollected], [undefined, undefined, undefined, undefined]);
  assert.deepEqual([sample.account.brief, sample.account.notCollected, sample.tabs.length], [undefined, undefined, 6]);
  // Nor does a researched account narrate itself. It has no footnote under its pages, and no line on a
  // person's record about which lookup returned them or their photo. The sample keeps the footnote that
  // says its data is fictional.
  assert.deepEqual([listed.account.footnote, m.account.footnote], [undefined, undefined]);
  assert.match(sample.account.footnote, /^Fictional/);
  for (const model of [m, listed]) {
    assert.ok(Object.values(model.people).every((p: any) => p.note === undefined));
    // Which provider or play answered is kept to the run's log on Activity. Nothing else a page draws
    // for the account names one: not its header, its chart, or a person's fields and rows.
    const { runLog, enrichment, ...page } = model.account;
    const records = Object.values(model.people).map(({ sections, ...rest }: any) => rest);
    assert.doesNotMatch(JSON.stringify([page, records]), /Deepline|ZoomInfo|crustdata|company-to-contact|person[-_ ]to[-_ ](email|phone)/i);
    assert.ok(runLog.lookups.length > 0);
  }
  const overview = readFileSync(resolve(import.meta.dirname, '..', 'app', '[account]', '(account)', 'page.tsx'), 'utf8');
  assert.deepEqual(
    [...overview.matchAll(/<(?:Panel\s+title="([^"]+)"|(OrgPanel)\b)/g)].map((match) => match[1] ?? match[2]),
    ['Signals', 'Agentic tools', 'Recommended outreach', 'Buying group', 'OrgPanel'],
  );
  assert.doesNotMatch(overview, /AccountBrief|notCollected/);
  // No block or tab is called Intent or Posts, and the two old tabs only send their addresses on to Signals.
  assert.doesNotMatch(overview, /title="(Intent|Posts[^"]*)"/);
  assert.ok(!tabs.some(([key, label]) => ['intent', 'posts'].includes(key) || /intent|posts/i.test(label)));
  for (const old of ['intent', 'posts']) {
    const route = readFileSync(resolve(import.meta.dirname, '..', 'app', '[account]', '(account)', old, '[[...id]]', 'page.tsx'), 'utf8');
    assert.match(route, /redirect\(m\.to\(/, old);
    assert.doesNotMatch(route, /<Panel|<Sheet|SignalRow|PostRow/, old);
  }
  // A rep reads one list of signals. No page lists posts beside it: the Signals tab draws the one panel,
  // a person's page draws their signals and no posts, and no component draws a row or a sheet for a post.
  // An address that names a post is sent on to the record that rests on it.
  const page = (...path: string[]) => readFileSync(resolve(import.meta.dirname, '..', 'app', '[account]', ...path), 'utf8');
  const signalsTab = page('(account)', 'signals', '[[...id]]', 'page.tsx');
  assert.deepEqual([...signalsTab.matchAll(/<Panel\s+title=(?:"([^"]+)"|\{)/g)].map((match) => match[1]), ['Signals']);
  assert.match(signalsTab, /redirect\(to\('posts', post\)\)/);
  const personPage = page('people', '[id]', 'page.tsx');
  assert.deepEqual([...personPage.matchAll(/<Panel title="([^"]+)"/g)].map((match) => match[1]), ['Context', 'Signals', 'Contact', 'Profiles', 'Reporting']);
  assert.match(overview, /if \(post\) redirect\(postSheetHref\(post, /);
  const components = readFileSync(resolve(import.meta.dirname, '..', 'components', 'records.tsx'), 'utf8');
  for (const source of [overview, signalsTab, personPage, components]) assert.doesNotMatch(source, /PostRow|PostSheet|OwnPostRow|PostBody|matchPosts|postAuthors|overviewPosts|title="Posts"|kind="posts"/);
  // An account with no recommendation says so in a few words, and one whose research is running says that.
  assert.deepEqual([m.outreach(), m.account.emptyOutreach], [null, 'No recommendation yet.']);
  // A section nothing is collected for keeps its tab and its block. Each says so in one line, and has nothing to list.
  assert.deepEqual(listed.tabs, tabs);
  for (const name of ['intent', 'tools', 'posts']) assert.ok(listed.unsupported(name)!.length <= 80 && !listed.unsupported(name)!.includes('\n'), name);
  assert.deepEqual([listed.intentKeys(), listed.confirmedTools(), listed.posts, listed.heldPosts], [[], [], [], []]);
  // The header carries the provider's short statement of what the company does, or its industry and place.
  assert.equal(listed.account.description, 'Warehouse robots for online grocers.');
  assert.equal(m.account.description, 'Robotics · Leeds, UK');
  // How the contact lookups ended sits on Activity, work emails and phones counted apart, with where the
  // company's description came from.
  assert.equal(listed.people.annie.phone, 'Not looked up');
  assert.deepEqual(listed.account.enrichment, [
    ['Work emails found', '1 of 2'],
    ['Work emails not found by the provider', '1'],
    ['Phones found', '1 of 2'],
    ['Phones not looked up', '1'],
    ['Company description', 'PredictLeads company record · 7 Dec 2026'],
  ]);
  // An account with nobody published has no lookups to count.
  assert.deepEqual(createModel(fromLive({ ...structuredClone(record), people: {}, recommendation: undefined, coverage: [], gaps: [] })).account.enrichment, []);
});

test('what the research wrote about a saved account stays with the record it belongs to', () => {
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
  // The suggested first contact leads the buying group, and their own record marks them as that in a word.
  assert.equal(shown.buyingGroup[0], 'mae');
  assert.deepEqual(shown.people.mae.rows.find((row: any) => row.label === 'First contact'), { label: 'First contact', value: 'Suggested' });
  assert.ok(!shown.people.p1.rows.some((row: any) => row.label === 'First contact'));
  // A role is named alone, on the pill and in the person's own rows. One with a cited source carries the
  // dark pill and one with only a title behind it stays grey, so the page never draws an inferred role as
  // a sourced one. How the role was arrived at is not written beside it.
  assert.deepEqual([shown.people.mae.name, shown.people.mae.role, shown.people.mae.roleTone], ['Mae Jemison', 'Champion', 'dark']);
  assert.deepEqual(['p1', 'p2', 'p3', 'annie'].map((key) => [shown.people[key].role, shown.people[key].roleTone]), [['Evaluator', ''], ['Evaluator', ''], ['Contact', ''], ['', '']]);
  assert.deepEqual(shown.people.p1.rows.find((row: any) => row.label === 'Buying role'), { label: 'Buying role', value: 'Evaluator' });
  assert.deepEqual(shown.people.mae.rows.find((row: any) => row.label === 'Buying role'), { label: 'Buying role', value: 'Champion' });
  assert.ok(!shown.people.annie.rows.some((row: any) => row.label === 'Buying role'));
  // The record is as the research left it: the label, its basis and its reasoning are all still there.
  assert.deepEqual(saved.people.p1.buyingRole, { label: 'Possible evaluator', basis: 'title', rationale: 'Why the research gave this role, at length.' });
  // No row of anyone's record has a line of explanation under it, and nothing a page draws for the
  // account carries the research's paragraphs or the words for how a role was read.
  for (const entry of Object.values(shown.people) as any[]) for (const row of entry.rows) assert.deepEqual(Object.keys(row).filter((name) => !['label', 'value', 'unknown', 'tone'].includes(name)), [], entry.name + ' · ' + row.label);
  const drawn = JSON.stringify([shown.account, Object.values(shown.people).map(({ sections, ...rest }: any) => rest), shown.searchIndex()]);
  assert.doesNotMatch(drawn, /possible (evaluator|sponsor)|read from the job title|source cited by the agent|Suggested by the|at length|Two sources disagree|Not looked up in this run/i);
  assert.ok(!drawn.includes(rationale));
  // The run's notes on Activity are entries: who was suggested first, and every open question. The
  // reasoning written beside them is not drawn there either.
  assert.deepEqual(shown.account.runLog.notes.first, { key: 'mae', name: 'Mae Jemison' });
  assert.deepEqual(shown.account.runLog.notes.gaps, saved.gaps.map((gap: any) => ({ question: gap.question })));
  assert.deepEqual(shown.account.runLog.notes.coverage, [{ role: 'Evaluator', label: 'Supported', tone: '', people: [{ key: 'annie', name: 'Annie Easley' }, { name: 'Dorothy Vaughan' }] }]);
  // Emails and phones are separate counts on Activity. A lookup a finished run left pending was never made, and is said to be that.
  assert.deepEqual(shown.account.enrichment, [
    ['Work emails found', '4 of 5'],
    ['Work emails not found by the provider', '1'],
    ['Phones found', '1 of 5'],
    ['Phones not looked up', '4'],
  ]);
  // A suggestion from the scripted pass is marked the same way. The run's notice says no model was
  // configured, and says nothing about how roles were read.
  saved.recommendation.basis = 'scripted';
  saved.run.mode = 'scripted';
  const scripted = createModel(fromLive(saved));
  assert.equal(scripted.people.mae.rows.find((row: any) => row.label === 'First contact').value, 'Suggested');
  assert.deepEqual(scripted.account.runLog.notice, { warn: false, title: 'Scripted pass.', text: 'No model is configured.' });
  // With every field found there is nothing outstanding to list.
  for (const entry of Object.values(saved.people) as any[]) Object.assign(entry, { email: field('found', 'a@northwind.example'), phone: field('found', '+44 20 7946 0000') });
  assert.deepEqual(createModel(fromLive(saved)).account.enrichment, [['Work emails found', '5 of 5'], ['Phones found', '5 of 5']]);
});

// ---------------------------------------------------------------- A reporting tree
// The same people list with a provider's chart saved beside it, as the agent leaves it: each position with
// the manager the provider gave, and the agent's joins to the people and rows that carry the same whole name.
// Mae is in the buying group, on the roster and on the chart. Rex is a roster row. Dorothy was found and
// never published. Annie is in the buying group and the chart does not name her.
const spot = (id: string, name: string | undefined, title: string, managerId: string | null, join: object = {}) => ({ id, name, title, managerId, nodeType: 'position', ...join });
const treed: any = structuredClone(list);
treed.orgTree = {
  status: 'available',
  provider: 'theorg',
  source: 'The Org',
  origin: 'api',
  endpoint: 'https://api.theorg.com/v1.2/companies/org-chart?domain=northwind.example&section=orgChart',
  checkedAt: '2026-12-08T09:00:00.000Z',
  triedAt: '2026-12-08T09:00:00.000Z',
  nodes: [
    spot('t-rex', 'Rex Walls', 'Maintenance Contractor', 't-mae', { rowId: 'rex' }),
    spot('t-kat', 'Katherine Johnson', 'Founder', null),
    spot('t-mae', 'Mae Jemison', 'VP Engineering', 't-kat', { personKey: 'mae', rowId: 'mae' }),
    spot('t-mary', 'Mary Jackson', 'Staff Engineer', 't-mae'),
    spot('t-sam', 'Sam Okafor', 'Engineer', 't-mary'),
    // A position with nobody named, and one for someone a lookup found and the research never published.
    spot('t-open', undefined, 'Head of Design', 't-kat'),
    spot('t-dot', 'Dorothy Vaughan', 'VP of Sales', 't-kat', { personKey: 'dorothy' }),
    // No manager and nobody under them, and a manager the provider named and did not return.
    spot('t-lena', 'Lena Park', 'Advisor', null),
    spot('t-otto', 'Otto Hahn', 'Analyst', 't-gone'),
  ],
};
const withTree = createModel(fromLive(treed));

test('a provider’s reporting lines are drawn as a tree, and everyone already on the account stays as they were', () => {
  const chart = withTree.account.org;
  const tree = chart.tree;
  // The roster's groups, the buying group and the people are exactly what they are without the tree.
  assert.deepEqual(groupsOf(withTree), groupsOf(listed));
  assert.deepEqual([withTree.buyingGroup, Object.keys(withTree.people)], [listed.buyingGroup, Object.keys(listed.people)]);
  assert.deepEqual([chart.kind, chart.available, chart.unplaced.cards], ['tiers', true, []]);
  // One top with people under it. Every line is one the provider gave: the largest branch first, then by
  // name, with the position nobody is named in last.
  assert.deepEqual(tree.roots, [{ id: 't-kat', outline: false }]);
  const kids = (id: string) => tree.nodes[id].kids;
  assert.deepEqual([kids('t-kat'), kids('t-mae'), kids('t-mary'), kids('t-sam')], [['t-mae', 't-dot', 't-open'], ['t-mary', 't-rex'], ['t-sam'], []]);
  assert.deepEqual(Object.keys(tree.nodes).sort(), ['t-dot', 't-kat', 't-mae', 't-mary', 't-open', 't-rex', 't-sam']);
  // A card is the provider's own name and title. Someone in the buying group opens their record and shows
  // their saved portrait. Someone found and never published is a name and a title, and opens nothing.
  const cardOf = (id: string) => {
    const { name, title, person, photo, vacant, tag } = tree.nodes[id];
    return { name, title, person, photo, vacant, tag };
  };
  assert.deepEqual(cardOf('t-mae'), { name: 'Mae Jemison', title: 'VP Engineering', person: 'mae', photo: base + '/photo/mae?v=20261207100300', vacant: undefined, tag: undefined });
  assert.deepEqual(cardOf('t-dot'), { name: 'Dorothy Vaughan', title: 'VP of Sales', person: undefined, photo: undefined, vacant: undefined, tag: undefined });
  assert.deepEqual(cardOf('t-open'), { name: 'Nobody named', title: 'Head of Design', person: undefined, photo: undefined, vacant: true, tag: undefined });
  // Positions with no line to draw sit apart. One whose manager was named and not returned says so.
  assert.deepEqual(tree.loose.map((card: any) => [card.name, card.tag]), [['Lena Park', undefined], ['Otto Hahn', 'Manager not on the chart']]);
  assert.deepEqual([tree.count, tree.inGroup, tree.closed], [9, 1, { overview: [], full: [] }]);
  // The buying group's people the chart does not name are listed as that. Nobody is placed by a guess.
  assert.deepEqual(tree.unplaced.map((card: any) => card.person), ['annie']);
  // Nothing beside the tree says whose lines they are or when they were read, and the roster adds nothing.
  assert.deepEqual([tree.note, tree.source, chart.note], [undefined, undefined, undefined]);
  assert.doesNotMatch(JSON.stringify(chart), /Reporting lines from|The Org/);

  // A person's record says who the chart puts them under and who it puts under them, by name and title.
  // The people under them are the row's value itself, with nothing written under it.
  assert.deepEqual(withTree.people.mae.reportsTo, { name: 'Katherine Johnson', title: 'Founder', person: undefined });
  assert.deepEqual(withTree.people.mae.rows.find((row: any) => row.label === 'Direct reports'), { label: 'Direct reports', value: 'Mary Jackson, Rex Walls' });
  const crowded = changed(treed, (a) => {
    for (let i = 0; i < 7; i++) a.orgTree.nodes.push(spot('t-extra-' + i, 'Extra Person ' + i, 'Engineer', 't-mae'));
  });
  assert.match(crowded.people.mae.rows.find((row: any) => row.label === 'Direct reports').value, /^(?:[^,]+, ){5}[^,]+ and 3 more$/);
  // Someone the chart does not name has no line, and their record says so in a few words.
  assert.deepEqual([withTree.people.annie.reportsTo, withTree.people.annie.reportingNote], [undefined, 'Not on the org chart']);
  assert.ok(!withTree.people.annie.rows.some((row: any) => row.label === 'Direct reports'));
  // The sample's own manager fields are not borrowed for it, so nothing else reads a tree into these people.
  assert.ok(Object.values(withTree.people).every((p: any) => !p.manager && !p.reports));
  assert.deepEqual([withTree.orgPlaced(), withTree.reportsOf('mae')], [[], []]);

  // Search finds the positions that are nobody else on the account, beside the roster's rows.
  const org = withTree.searchIndex().filter((entry) => entry.scope === 'org');
  assert.deepEqual(org.map((entry) => entry.title).sort(), ['Dorothy Vaughan', 'Ida Rhodes', 'Joe Bloggs', 'Katherine Johnson', 'Lena Park', 'Mary Jackson', 'Otto Hahn', 'Rex Walls', 'Sam Okafor']);
  assert.ok(org.every((entry) => entry.href === base + '/org' && entry.details.every(Boolean)));
});

test('a manager in the buying group opens their own record, and what the tree cannot say is said plainly', () => {
  const at = (account: any, id: string) => account.orgTree.nodes.find((node: any) => node.id === id);
  // Annie is on the chart under Mae. Both are in the buying group, so the line leads from one record to the other.
  const both = changed(treed, (a) => a.orgTree.nodes.push(spot('t-annie', 'Annie Easley', 'Head of Developer Productivity', 't-mae', { personKey: 'annie', rowId: 'annie-e' })));
  assert.deepEqual(both.people.annie.reportsTo, { name: 'Mae Jemison', title: 'VP Engineering', person: 'mae' });
  assert.deepEqual([both.account.org.tree.inGroup, both.account.org.tree.unplaced, both.account.org.tree.nodes['t-annie'].person], [2, [], 'annie']);
  // The top of the chart, and a position whose manager was not returned, have no line and say which it is.
  const top = changed(treed, (a) => (at(a, 't-kat').personKey = 'annie'));
  assert.deepEqual([top.people.annie.reportsTo, top.people.annie.reportingNote], [undefined, 'No manager stated']);
  const cut = changed(treed, (a) => (at(a, 't-otto').personKey = 'annie'));
  assert.deepEqual([cut.people.annie.reportsTo, cut.people.annie.reportingNote], [undefined, 'Manager not on the chart']);
  // A manager's position with nobody named in it is named by its title.
  const under = changed(treed, (a) => a.orgTree.nodes.push(spot('t-annie', 'Annie Easley', 'Designer', 't-open', { personKey: 'annie' })));
  assert.deepEqual([under.people.annie.reportsTo.name, under.people.annie.reportsTo.title, under.people.annie.reportsTo.person], ['Head of Design (nobody named)', undefined, undefined]);

  // A tree seeded from a saved response, and one a later read could not replace, are drawn the same way:
  // the tree, with no line about how it was read. What a read came to is in the run's lookups on Activity.
  const seeded = changed(treed, (a) => Object.assign(a.orgTree, { origin: 'file', file: 'saved-response.json', seededAt: '2026-12-08T10:00:00.000Z', detail: 'Seeded from a saved response of The Org’s org-chart request (saved-response.json). No call was made to read it.' }));
  const kept = changed(treed, (a) => (a.orgTree.detail = 'The latest read did not replace it: The Org could not be reached, after 3 attempts. The tree shown was read on 2026-12-08.'));
  for (const model of [seeded, kept]) {
    assert.equal(model.account.org.tree.count, 9);
    assert.doesNotMatch(JSON.stringify(model.account.org), /Reporting lines from|Seeded from|latest read|saved-response/);
  }

  // With no tree read, or a read that returned none, nothing is drawn and no line is claimed for anyone.
  for (const state of [{ status: 'unavailable', detail: 'The Org has no org chart for northwind.example (its API answered 404).' }, { status: 'error', detail: 'The Org could not be reached, after 3 attempts.' }, { status: 'pending' }]) {
    const none = changed(treed, (a) => (a.orgTree = { provider: 'theorg', source: 'The Org', nodes: [], ...state }));
    assert.equal(none.account.org.tree, undefined, state.status);
    assert.equal(none.account.reportingNote, 'Not known');
    assert.ok(Object.values(none.people).every((p: any) => !p.reportsTo && !p.reportingNote));
    assert.equal(none.account.org.note, undefined);
    assert.deepEqual(none.searchIndex().filter((entry) => entry.scope === 'org').map((entry) => entry.title).sort(), ['Ida Rhodes', 'Joe Bloggs', 'Rex Walls']);
  }
  // A record saved before any tree existed reads as it always did.
  assert.deepEqual([listed.account.org.tree, listed.account.reportingNote], [undefined, 'Not known']);
});

test('the tree is drawn over any roster or none, opens to its top when large, and draws no line it was not given', () => {
  // Over a ZoomInfo chart the departments and tiers stay. The roster says nothing beside its filters unless
  // it is not the whole list, and then only how many of the provider's count it shows.
  const placed = changed(record, (a) => {
    a.orgTree = structuredClone(treed.orgTree);
    for (const node of a.orgTree.nodes) delete node.rowId;
    a.orgTree.nodes.find((node: any) => node.id === 't-mae').rowId = '2';
  });
  assert.deepEqual(placed.account.org.groups.map((group: any) => [group.name, group.count]), [['C-Suite', 1], ['Engineering & Technical', 2]]);
  assert.equal(placed.account.org.note, undefined);
  assert.equal(changed(record, (a) => (a.orgChart.fetched = { limit: 3, reported: 812, pages: 1, returned: 3, unique: 3, repeated: 0, unnamed: 0, order: 'rank' })).account.org.note, '3 of 812 people');
  assert.deepEqual([placed.account.org.tree.nodes['t-mae'].person, placed.account.org.tree.count], ['mae', 9]);

  // With no roster at all the tree is still drawn, and the roster's own blank still says why it is missing.
  const bare = (nodes?: object[]) => (a: any) => {
    a.orgChart = { status: 'unavailable', source: 'Org chart', detail: 'Reading the people of a company is turned off for this server.', rows: [], reportingLines: [] };
    a.orgTree = { ...structuredClone(treed.orgTree), ...(nodes ? { nodes } : {}) };
    for (const node of a.orgTree.nodes) delete node.rowId;
  };
  const alone = changed(record, bare()).account.org;
  assert.deepEqual([alone.available, alone.blank, alone.tree.count, alone.tree.roots, alone.tree.nodes['t-mae'].person], [false, 'Reading the people of a company is turned off for this server.', 9, [{ id: 't-kat', outline: false }], 'mae']);

  // A large chart opens to its top on the overview, and a top with many branches is drawn as a list.
  const many = [spot('r', 'Root Person', 'Chief Executive', null)];
  for (let b = 0; b < 8; b++) {
    many.push(spot('b' + b, 'Branch Lead ' + b, 'Director', 'r'));
    for (let l = 0; l < 6; l++) many.push(spot(`b${b}-${l}`, `Member ${b} ${l}`, 'Engineer', 'b' + b));
  }
  const wide = changed(record, bare(many)).account.org.tree;
  assert.deepEqual([wide.count, wide.roots, [...wide.closed.overview].sort(), wide.closed.full], [57, [{ id: 'r', outline: true }], Array.from({ length: 8 }, (_, b) => 'b' + b), []]);

  // Managers that lead round in a loop, or to the position itself, have no top. No line is drawn for them.
  const round = changed(record, bare([spot('a', 'Ann Able', 'Lead', 'b'), spot('b', 'Bob Baker', 'Lead', 'a'), spot('c', 'Cy Self', 'Lead', 'c')])).account.org.tree;
  assert.deepEqual([round.roots, Object.keys(round.nodes), round.loose.map((card: any) => card.name), round.count], [[], [], ['Ann Able', 'Bob Baker', 'Cy Self'], 3]);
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

// ---------------------------------------------------------------- One decision for the lead signal and the first contact
test('a recommendation recorded with its comparison decides which signal leads and who is first, and an earlier record is read as it was', () => {
  const JUNE = Date.UTC(2026, 5, 10);
  const firstRow = (m: any, key: string) => m.people[key].rows.some((row: any) => row.label === 'First contact');
  // As records were saved before: the research names the Java 8 deadline, the buying-group pass names
  // Annie, and the recommendation is to Mae. Each is read where it always was.
  const earlier = researched(() => {}, JUNE);
  assert.deepEqual([earlier.topKey(), earlier.buyingGroup, firstRow(earlier, 'annie'), firstRow(earlier, 'mae'), earlier.outreach()?.person, earlier.account.runLog.notes.first.key], ['java-8', ['annie', 'mae'], true, false, 'mae', 'annie']);

  // The same record with the recommendation recorded as the agent records it now (apps/agent/lib/store.ts):
  // to Mae, leading with the review queue, which a source dates to the month. The Signals list leads with
  // that finding, though the research named another, and Mae is the first contact on the people list and
  // in the run's notes, though the buying-group pass named Annie. Nothing of either earlier choice is
  // rewritten: `signals.top` and `recommendation` are as they were saved.
  const decided = (lead?: string) => (account: any) => {
    account.signals.findings[0].sources = [{ ...talk, date: '2026-06' }];
    account.outreach.findings = ['queue', 'java-8'];
    account.outreach.ranking = { ...(lead ? { lead } : {}), compared: [], basis: 'research' };
  };
  const ranked = researched(decided('queue'), JUNE);
  assert.deepEqual([ranked.topKey(), ranked.intentKeys(), ranked.buyingGroup, firstRow(ranked, 'mae'), firstRow(ranked, 'annie'), ranked.outreach()?.person, ranked.account.runLog.notes.first.key], ['queue', ['queue', 'java-8', 'agents'], ['mae', 'annie'], true, false, 'mae', 'mae']);
  // A recommendation that rests on no finding still says who is first, and leaves the lead to the research.
  const noLead = researched(decided(), JUNE);
  assert.deepEqual([noLead.topKey(), noLead.buyingGroup[0]], ['java-8', 'mae']);
  // The lead is read on the day like any finding: one no source dates does not lead, whoever named it, and
  // one that has run out of days gives way to the finding the research named.
  assert.equal(researched(decided('agents'), JUNE).topKey(), 'java-8');
  assert.equal(researched((account) => void (decided('queue')(account), (account.signals.findings[0].sources = [{ ...talk, date: '2026-03' }])), JUNE).topKey(), 'java-8');

  // A recommendation the page does not draw decides neither. One written from a finding the research has
  // since retired is withheld whole, so the research's finding leads and the buying-group pass's contact
  // is marked again.
  const retired = researched((account) => {
    decided('queue')(account);
    account.signals.retired = [{ ...account.signals.findings[0], retired: { at: '2026-06-09T10:00:00.000Z', runId: 'run-3', reason: 'No longer something a rep would raise.' } }];
    account.signals.findings = account.signals.findings.slice(1);
  }, JUNE);
  assert.deepEqual([retired.outreach(), retired.topKey(), retired.buyingGroup, firstRow(retired, 'annie'), firstRow(retired, 'mae')], [null, 'java-8', ['annie', 'mae'], true, false]);
});
