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
