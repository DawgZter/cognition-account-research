// Checks for the reader behind the domain-researched account pages. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { normalizeDomain } from './domain.ts';

const store = mkdtempSync(join(tmpdir(), 'live-test-'));
process.env.ACCOUNT_STORE_DIR = store;
const live = await import('./live.ts');

const field = (status: string, value?: string) => ({ status, value });
const person = (key: string, name: string, title: string, label: string, published = true) => ({
  key,
  name,
  firstName: name.split(' ')[0],
  lastName: name.split(' ')[1],
  title,
  source: 'Deepline company-to-contact',
  foundBy: ['Who evaluates developer tooling?'],
  evidence: { role: [], company: [], identity: [] },
  observedAt: '2026-12-07T10:00:00.000Z',
  publishedAt: published ? '2026-12-07T10:01:00.000Z' : undefined,
  buyingRole: { label, basis: 'title', rationale: 'Read from the title.' },
  email: field('found', key + '@example.com'),
  phone: field('pending'),
});
const row = (id: string, name: string, department: string, tier: number, subTier: number, personKey?: string) => ({ id, name, firstName: name.split(' ')[0], lastName: name.split(' ')[1], title: 'Title', department, tier, subTier, personKey });
const account: any = {
  schema: live.SCHEMA,
  domain: 'example.com',
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:05:00.000Z',
  identity: { status: 'resolved', source: 'Deepline company-to-info', name: 'Example Systems' },
  run: { id: 'r1', kind: 'first', status: 'completed', mode: 'scripted', model: 'Scripted pass (no model)', startedAt: '2026-12-07T10:00:00.000Z', updatedAt: '2026-12-07T10:05:00.000Z', steps: [] },
  history: [],
  people: {
    grace: person('grace', 'Grace Hopper', 'VP of Engineering', 'Possible sponsor'),
    barbara: person('barbara', 'Barbara Liskov', 'Staff Software Engineer', 'Practitioner'),
    edsger: person('edsger', 'Edsger Dijkstra', 'Head of Developer Productivity', 'Possible evaluator'),
    joan: person('joan', 'Joan Clarke', 'VP of Sales', 'Contact', false),
  },
  searches: [],
  orgChart: {
    status: 'available',
    source: 'ZoomInfo org chart',
    rows: [
      row('1', 'Joan Clarke', 'Sales', 1, 1),
      row('2', 'Alan Turing', 'Engineering & Technical', 2, 2),
      row('3', 'Edsger Dijkstra', 'Engineering & Technical', 2, 1, 'edsger'),
      row('4', 'Grace Hopper', 'Engineering & Technical', 1, 1, 'grace'),
      row('5', 'Ada Lovelace', 'C-Suite', 1, 2),
    ],
    reportingLines: [],
  },
  recommendation: { person: 'barbara', rationale: 'Chosen for the test.', basis: 'scripted', at: '2026-12-07T10:04:00.000Z' },
  coverage: [],
  gaps: [],
};

test('a typed domain normalizes the way the agent stores it', () => {
  for (const input of ['Vercel.com', 'https://www.vercel.com/pricing', 'someone@vercel.com']) assert.equal(live.normalizeDomain(input), 'vercel.com');
  for (const input of ['', 'vercel', '../secrets', 'a..b.com']) assert.equal(live.normalizeDomain(input), null);
  // The entry form previews a typed domain in the browser by this same rule, not by a copy of it.
  assert.equal(live.normalizeDomain, normalizeDomain);
});

test('only saved accounts with the current shape are read, by their exact domain', async () => {
  writeFileSync(join(store, 'example.com.json'), JSON.stringify(account));
  writeFileSync(join(store, 'old.example.json'), JSON.stringify({ ...account, schema: 0, domain: 'old.example' }));
  writeFileSync(join(store, 'broken.example.json'), '{ half a doc');
  assert.equal((await live.readLive('example.com'))?.identity.name, 'Example Systems');
  for (const address of ['old.example', 'broken.example', 'missing.example', '../example.com', 'EXAMPLE.com']) assert.equal(await live.readLive(address), null);
  assert.deepEqual((await live.listLive()).map((saved) => saved.domain), ['example.com']);
});

test('the buying group is the published people, first contact leading', () => {
  assert.deepEqual(live.buyingGroup(account).map((p) => p.key), ['barbara', 'edsger', 'grace']);
  assert.deepEqual(live.contactProgress(account), { total: 6, found: 3, pending: 0 });
  // A lookup still marked pending after the run ended was never made.
  assert.equal(live.fieldState(account, account.people.grace.phone), 'skipped');
  const running = { ...account, run: { ...account.run, status: 'running', updatedAt: new Date().toISOString() } };
  assert.equal(live.fieldState(running, account.people.grace.phone), 'pending');
  // A run still marked open that has saved nothing for twenty minutes has stopped. The page stops waiting
  // for it and says so, and its unfinished lookups read as never made.
  const at = Date.parse(running.run.updatedAt);
  assert.deepEqual([live.isActive(running, at + 19 * 60_000), live.isStalled(running, at + 19 * 60_000)], [true, false]);
  assert.deepEqual([live.isActive(running, at + 20 * 60_000), live.isStalled(running, at + 20 * 60_000)], [false, true]);
  const stalled = { ...running, run: { ...running.run, updatedAt: new Date(at - 21 * 60_000).toISOString() } };
  assert.equal(live.runState(stalled), 'Research stopped responding');
  assert.equal(live.fieldState(stalled, account.people.grace.phone), 'skipped');
  assert.equal(live.isStalled(account), false);
  // A contact field is being looked up only when the open run has started its lookup and has not saved the
  // answer yet. A field that is merely pending is waiting, and so is every other field of the same person.
  const out = { ...running, run: { ...running.run, tried: ['grace:phone'] } };
  assert.deepEqual([live.lookingUp(out, 'grace', 'phone'), live.lookingUp(out, 'grace', 'email'), live.lookingUp(out, 'edsger', 'phone'), live.lookingUp(running, 'grace', 'phone')], [true, false, false, false]);
  assert.equal(live.lookingUp(out, 'nobody', 'phone'), false);
  // Once the answer is saved, stamped after the run began, the lookup is over, whatever it found.
  const answered = { ...out, people: { ...out.people, grace: { ...out.people.grace, phone: { status: 'missing', checkedAt: '2026-12-07T10:02:00.000Z' } } } };
  assert.equal(live.lookingUp(answered, 'grace', 'phone'), false);
  // A refresh looking up again a field an earlier run settled: the earlier stamp is from before this run.
  const again = { ...out, people: { ...out.people, grace: { ...out.people.grace, phone: { status: 'missing', checkedAt: '2026-12-01T09:00:00.000Z' } } } };
  assert.equal(live.lookingUp(again, 'grace', 'phone'), true);
  assert.deepEqual([live.contactOutcomes(again).phone.pending, live.contactOutcomes(again).phone.missing], [3, 0]);
  // Nothing is being looked up once the run has ended or stopped saving, whatever it had started.
  assert.equal(live.lookingUp({ ...account, run: { ...account.run, tried: ['grace:phone'] } }, 'grace', 'phone'), false);
  assert.equal(live.lookingUp(out, 'grace', 'phone', at + 20 * 60_000), false);
});

test('the chart groups by department and tier, leadership and engineering first', () => {
  const groups = live.departments(account);
  assert.deepEqual(groups.map((g) => g.name), ['C-Suite', 'Engineering & Technical', 'Sales']);
  const engineering = groups[1];
  assert.deepEqual(engineering.tiers.map((band) => [band.tier, band.rows.map((r) => r.name)]), [[1, ['Grace Hopper']], [2, ['Edsger Dijkstra', 'Alan Turing']]]);
  assert.equal(engineering.inGroup, 2);
  assert.deepEqual(live.titleGroups(live.buyingGroup(account)).map((g) => [g.label, g.people.length]), [['Vice president titles', 1], ['Head and director titles', 1], ['Individual contributor titles', 1]]);
});

test('addresses and formatting stay stable', () => {
  assert.equal(live.liveTo('vercel.com', 'org', null, { dept: 'Engineering & Technical' }), '/accounts/vercel.com/org?dept=Engineering+%26+Technical');
  assert.equal(live.liveTo('vercel.com', 'people', 'ada-lovelace'), '/accounts/vercel.com/people/ada-lovelace');
  assert.equal(live.dayTime('2026-12-07T11:03:35.000Z'), '7 Dec 2026, 11:03 UTC');
  assert.deepEqual([live.money(90_000_000), live.money(1_500_000_000), live.money(undefined)], ['$90M', '$1.5B', '']);
});

test('a portrait is served only when the account record names a saved image', async () => {
  const withPhotos = structuredClone(account);
  withPhotos.people.grace.photo = { status: 'found', file: 'grace.jpg', type: 'image/jpeg', checkedAt: '2026-12-07T12:10:00.000Z' };
  withPhotos.people.edsger.photo = { status: 'missing', detail: 'No photo returned by the LinkedIn profile read.' };
  withPhotos.people.barbara.photo = { status: 'found', file: '../example.com.json' };
  // An org chart row with its own portrait, for someone with no people record.
  withPhotos.orgChart.rows[1].photo = { status: 'found', file: 'org-2.png', type: 'image/png', checkedAt: '2026-12-07T12:20:00.000Z' };
  withPhotos.orgChart.photos = { status: 'done', updatedAt: '2026-12-07T12:20:00.000Z' };
  writeFileSync(join(store, 'example.com.json'), JSON.stringify(withPhotos));
  mkdirSync(join(store, 'photos', 'example.com'), { recursive: true });
  writeFileSync(join(store, 'photos', 'example.com', 'grace.jpg'), Buffer.from([0xff, 0xd8, 0xff]));
  writeFileSync(join(store, 'photos', 'example.com', 'org-2.png'), Buffer.from([0x89, 0x50]));
  writeFileSync(join(store, 'photos', 'example.com', 'stray.jpg'), Buffer.from([0xff]));

  assert.deepEqual(await live.readPhoto('example.com', 'grace'), { bytes: Buffer.from([0xff, 0xd8, 0xff]), type: 'image/jpeg' });
  assert.deepEqual(await live.readPhoto('example.com', 'org-2'), { bytes: Buffer.from([0x89, 0x50]), type: 'image/png' });
  // No photo on record, a record pointing outside the photo folder, a file no record names, an unknown person and an unknown account all get nothing.
  for (const [domain, key] of [['example.com', 'edsger'], ['example.com', 'barbara'], ['example.com', 'stray'], ['example.com', 'nobody'], ['missing.example', 'grace']]) assert.equal(await live.readPhoto(domain, key), null);
  assert.equal(live.photoSrc(withPhotos, withPhotos.people.grace.photo), '/accounts/example.com/photo/grace?v=20261207121000');
  assert.equal(live.photoSrc(withPhotos, withPhotos.orgChart.rows[1].photo), '/accounts/example.com/photo/org-2?v=20261207122000');
  assert.equal(live.photoSrc(withPhotos, withPhotos.people.edsger.photo), null);
  assert.equal(live.photoSrc(withPhotos, undefined), null);
  // A person's own portrait leads. Their org chart row's is used when they have none.
  assert.equal(live.portraitOf(withPhotos.people.grace, withPhotos.orgChart.rows[1]).file, 'grace.jpg');
  assert.equal(live.portraitOf(withPhotos.people.edsger, withPhotos.orgChart.rows[1]).file, 'org-2.png');
  assert.deepEqual(live.orgPhotos(withPhotos), { total: 5, found: 1, waiting: 4, running: false });
});

test('an open page keeps refreshing through a long follow-up phase, and stops when the pass does', () => {
  const start = Date.parse('2026-12-07T13:08:43.000Z');
  const minute = 60_000;
  const at = (ms: number) => new Date(ms).toISOString();
  const pass = (status: string, updatedAt: number) => ({ ...account, orgChart: { ...account.orgChart, photos: { status, updatedAt: at(updatedAt) } } });
  // The agent marks the pass alive every 30 seconds for as long as it runs. Fifteen minutes in, a page
  // reading the store between two beats still sees it running.
  for (let elapsed = 0; elapsed <= 15 * minute; elapsed += 30_000) assert.equal(live.orgPhotos(pass('running', start + elapsed), start + elapsed + 29_000).running, true, `at ${elapsed / 1000}s`);
  // The case that went wrong: the last mark is from the final batch and follow-ups save results for
  // eight more minutes without marking. Read then, the pass looked stopped. With marks, it does not.
  assert.equal(live.orgPhotos(pass('running', start + 7 * minute), start + 11 * minute).running, false);
  assert.equal(live.orgPhotos(pass('running', start + 10.5 * minute), start + 11 * minute).running, true);
  // A finished or paused pass stops the refreshing at once, and a server that died mid-pass stops it after three minutes.
  assert.equal(live.orgPhotos(pass('done', start + 15 * minute), start + 15 * minute + 1000).running, false);
  assert.equal(live.orgPhotos(pass('paused', start + 15 * minute), start + 15 * minute + 1000).running, false);
  assert.equal(live.orgPhotos(pass('running', start), start + 3 * minute).running, false);
  assert.equal(live.orgPhotos(account, start).running, false);
});

test('an open page can tell when its record has moved on, and whether anything is still writing', () => {
  const at = Date.parse('2026-12-08T10:00:00.000Z');
  const iso = (ms: number) => new Date(ms).toISOString();
  // The failed account a rep has open.
  const failed = { ...account, updatedAt: iso(at), run: { ...account.run, id: 'r1', status: 'failed', updatedAt: iso(at) } };
  const before = live.liveState(failed, at + 60_000);
  assert.equal(before.active, false);
  assert.equal(live.liveState(failed, at + 3_600_000).version, before.version);
  // Refresh admits a new run. The version differs at once, before any lookup has saved anything, and the
  // state says the page should keep reading.
  const refreshed = { ...failed, updatedAt: iso(at + 61_000), run: { ...failed.run, id: 'r2', kind: 'refresh', status: 'running', updatedAt: iso(at + 61_000) } };
  const running = live.liveState(refreshed, at + 62_000);
  assert.notEqual(running.version, before.version);
  assert.equal(running.active, true);
  // Each finding saved moves the version on, and so does the run settling.
  const found = { ...refreshed, updatedAt: iso(at + 90_000), run: { ...refreshed.run, updatedAt: iso(at + 90_000) } };
  assert.notEqual(live.liveState(found, at + 91_000).version, running.version);
  const settled = { ...found, run: { ...found.run, status: 'completed' } };
  assert.deepEqual([live.liveState(settled, at + 92_000).active, live.liveState(settled, at + 92_000).version === live.liveState(found, at + 92_000).version], [false, false]);
  // A photo pass that starts after research has finished is a change too, and keeps the page reading.
  const photos = { ...settled, updatedAt: iso(at + 100_000), orgChart: { ...settled.orgChart, photos: { status: 'running', updatedAt: iso(at + 100_000) } } };
  assert.equal(live.liveState(photos, at + 101_000).active, true);
  assert.notEqual(live.liveState(photos, at + 101_000).version, live.liveState(settled, at + 101_000).version);
  // A run that stops saving changes the version without the record changing, so the header stops saying Researching.
  assert.notEqual(live.liveState(found, at + 90_000 + live.STALLED_MS).version, live.liveState(found, at + 91_000).version);
  assert.equal(live.liveState(found, at + 90_000 + live.STALLED_MS).active, false);
});

test('account search covers the buying group, everyone else on the org chart, and the company facts', () => {
  const searchable = structuredClone(account);
  searchable.identity = { ...searchable.identity, hq: 'London', headcount: 420, industry: 'Software' };
  searchable.people.grace.photo = { status: 'found', file: 'grace.jpg', checkedAt: '2026-12-07T12:10:00.000Z' };
  searchable.orgChart.rows[1].photo = { status: 'found', file: 'org-2.png', checkedAt: '2026-12-07T12:20:00.000Z' };
  const entries = live.liveSearchIndex(searchable);
  const by = (scope: string) => entries.filter((entry) => entry.scope === scope);
  // Published people open their inspector on the overview, with their own portrait and role.
  assert.deepEqual(by('people').map((entry) => entry.title), ['Barbara Liskov', 'Edsger Dijkstra', 'Grace Hopper']);
  const grace = by('people').find((entry) => entry.key === 'grace')!;
  // The role is named alone. The record still holds the label the research gave it, and its basis: a
  // role with only a title behind it keeps the plain tone and is never drawn as a sourced one.
  assert.deepEqual([grace.href, grace.tag, grace.tone, grace.photo], ['/accounts/example.com?person=grace', 'Sponsor', '', '/accounts/example.com/photo/grace?v=20261207121000']);
  assert.deepEqual([searchable.people.grace.buyingRole.label, searchable.people.grace.buyingRole.basis], ['Possible sponsor', 'title']);
  assert.deepEqual(['Possible evaluator', 'possible sponsor', 'Champion', 'Contact', '', undefined].map(live.roleName), ['Evaluator', 'Sponsor', 'Champion', 'Contact', '', '']);
  // Everyone else on the chart is found too, and opens their department. Nobody is listed twice.
  assert.deepEqual(by('org').map((entry) => entry.title).sort(), ['Ada Lovelace', 'Alan Turing', 'Joan Clarke']);
  const alan = by('org').find((entry) => entry.title === 'Alan Turing')!;
  assert.deepEqual([alan.href, alan.photo, alan.meta], ['/accounts/example.com/org?dept=Engineering+%26+Technical', '/accounts/example.com/photo/org-2?v=20261207122000', 'Engineering & Technical · Tier 2.2']);
  // Facts are the ones the company lookup returned, and nothing else.
  assert.deepEqual(by('facts').map((entry) => [entry.title, entry.details[0]]), [['Website', 'example.com'], ['Headquarters', 'London'], ['Employees', '420'], ['Industry', 'Software']]);
  assert.deepEqual(live.liveSearchScopes.map(([scope]) => scope), ['people', 'org', 'facts']);
  // The inspector opens only for a published person.
  assert.equal(live.openPerson(searchable, 'grace')?.name, 'Grace Hopper');
  assert.equal(live.openPerson(searchable, 'joan'), undefined);
  assert.equal(live.openPerson(searchable, ['edsger', 'grace'])?.key, 'edsger');
  assert.equal(live.openPerson(searchable, undefined), undefined);
});

test('a hosted copy serves only the bundled snapshot, read-only', async () => {
  // The snapshot sits in hosted-accounts under the app's working directory, in the store's own layout.
  const app = mkdtempSync(join(tmpdir(), 'hosted-test-'));
  const snapshot = join(app, 'hosted-accounts');
  mkdirSync(join(snapshot, 'photos', 'saved.example'), { recursive: true });
  const saved = structuredClone(account);
  saved.domain = 'saved.example';
  // Taken mid-run, with a photo pass marked as running a moment ago.
  saved.run = { ...saved.run, status: 'running', updatedAt: new Date().toISOString() };
  saved.orgChart.photos = { status: 'running', updatedAt: new Date().toISOString() };
  saved.people.grace.photo = { status: 'found', file: 'grace.jpg', checkedAt: '2026-12-07T12:10:00.000Z' };
  writeFileSync(join(snapshot, 'saved.example.json'), JSON.stringify(saved));
  writeFileSync(join(snapshot, 'photos', 'saved.example', 'grace.jpg'), Buffer.from([0xff, 0xd8, 0xff]));
  writeFileSync(join(snapshot, 'README.md'), 'not an account');

  const cwd = process.cwd();
  assert.equal(live.hosted(), false);
  process.env.GTM_HOSTED_SNAPSHOT = '1';
  process.chdir(app);
  try {
    assert.equal(live.hosted(), true);
    // The local store, still configured, is not read: only what was bundled is.
    assert.ok(live.storeDir().endsWith(join('hosted-accounts')));
    assert.deepEqual((await live.listLive()).map((entry) => entry.domain), ['saved.example']);
    assert.equal(await live.readLive('example.com'), null);
    const loaded = (await live.readLive('saved.example'))!;
    assert.deepEqual(await live.readPhoto('saved.example', 'grace'), { bytes: Buffer.from([0xff, 0xd8, 0xff]), type: 'image/jpeg' });
    assert.equal(await live.readPhoto('example.com', 'grace'), null);
    // Nothing runs here, so a snapshot taken mid-run reads as settled and the page does not keep refreshing.
    assert.equal(live.isActive(loaded), false);
    assert.equal(live.orgPhotos(loaded).running, false);
    assert.equal(live.fieldState(loaded, loaded.people.grace.phone), 'skipped');
    // The entry form opens a saved domain and says plainly when there is none. It never starts research.
    assert.deepEqual(await live.openSaved('https://www.Saved.example/about'), { ok: true, href: '/accounts/saved.example' });
    const missing = await live.openSaved('vercel.com');
    assert.equal(missing.ok, false);
    assert.match((missing as { error: string }).error, /vercel\.com has no saved research here\. .*local workspace/);
    assert.deepEqual(await live.openSaved('not a domain'), { ok: false, error: 'Enter a company domain, such as vercel.com.' });
    // Search still covers the saved account.
    assert.ok(live.liveSearchIndex(loaded).some((entry) => entry.title === 'Grace Hopper' && entry.photo?.startsWith('/accounts/saved.example/photo/grace')));
  } finally {
    process.chdir(cwd);
    delete process.env.GTM_HOSTED_SNAPSHOT;
  }
  // Back on a local workspace the same record is live again.
  assert.equal(live.hosted(), false);
  assert.equal(live.isActive(saved), true);
});

test('a deployed copy with the hosted store reads live records, and keeps bundled ones as read-only snapshots', async () => {
  // Stands in for the private Blob store the hosted agent writes.
  const blobs = new Map<string, string | Buffer>();
  const reads: string[] = [];
  live.setBlobReader({
    text: async (path) => (reads.push(path), typeof blobs.get(path) === 'string' ? (blobs.get(path) as string) : null),
    bytes: async (path) => (reads.push(path), Buffer.isBuffer(blobs.get(path)) ? (blobs.get(path) as Buffer) : null),
    list: async (prefix) => [...blobs.keys()].filter((path) => path.startsWith(prefix)),
  });
  const app = mkdtempSync(join(tmpdir(), 'deployed-test-'));
  mkdirSync(join(app, 'hosted-accounts', 'photos', 'bundled.example'), { recursive: true });
  const record = (domain: string, extra: object = {}) => ({ ...structuredClone(account), domain, ...extra });
  const bundled = record('bundled.example');
  bundled.people.grace.photo = { status: 'found', file: 'grace.jpg', checkedAt: '2026-12-07T12:10:00.000Z' };
  writeFileSync(join(app, 'hosted-accounts', 'bundled.example.json'), JSON.stringify(bundled));
  writeFileSync(join(app, 'hosted-accounts', 'photos', 'bundled.example', 'grace.jpg'), Buffer.from([0xff, 0xd8, 0xff]));
  // One account is in both places. The live record is the one shown.
  writeFileSync(join(app, 'hosted-accounts', 'both.example.json'), JSON.stringify(record('both.example', { identity: { status: 'resolved', source: 's', name: 'Bundled copy' } })));

  const running = record('fresh.example', { updatedAt: '2026-12-08T09:00:00.000Z' });
  running.run = { ...running.run, status: 'running', updatedAt: new Date().toISOString() };
  running.orgChart = { ...running.orgChart, provider: 'deepline', source: 'Deepline people index', rows: [{ id: 'dl-ada', name: 'Ada Lovelace', firstName: 'Ada', lastName: 'Lovelace', title: 'Chief Technology Officer', department: '', photo: { status: 'found', file: 'org-dl-ada.jpg', checkedAt: '2026-12-08T09:00:00.000Z' } }, { id: 'dl-kj', name: 'Katherine Johnson', firstName: 'Katherine', lastName: 'Johnson', title: 'Staff Software Engineer', department: '' }] };
  blobs.set('accounts/fresh.example.json', JSON.stringify(running));
  blobs.set('accounts/both.example.json', JSON.stringify(record('both.example', { identity: { status: 'resolved', source: 's', name: 'Live copy' } })));
  blobs.set('accounts/photos/fresh.example/org-dl-ada.jpg', Buffer.from([0xff, 0xd8, 0x01]));
  // Another deployment's records, under another prefix, are not this one's.
  blobs.set('preview-accounts/other.example.json', JSON.stringify(record('other.example')));

  // Shaped like the token Vercel mints for the project, good for an hour. Nothing here verifies a signature.
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const projectToken = [part({ alg: 'RS256', typ: 'JWT' }), part({ sub: 'owner:me:project:gtm:environment:production', exp: Math.floor(Date.now() / 1000) + 3600 }), 'signature'].join('.');
  const cwd = process.cwd();
  const before = { ...process.env };
  Object.assign(process.env, { VERCEL: '1', VERCEL_URL: 'gtm-abc123.vercel.app', BLOB_READ_WRITE_TOKEN: 'test-token', VERCEL_OIDC_TOKEN: projectToken, VERCEL_AUTOMATION_BYPASS_SECRET: 'bypass-secret' });
  delete process.env.AGENT_URL;
  process.chdir(app);
  try {
    assert.deepEqual([live.storeMode(), live.hosted()], ['blob', false]);
    const listed = (await live.listLive()).map((entry) => [entry.domain, Boolean(entry.bundled)] as const).sort((a, b) => a[0].localeCompare(b[0]));
    assert.deepEqual(listed, [['both.example', false], ['bundled.example', true], ['fresh.example', false]]);
    const fresh = (await live.readLive('fresh.example'))!;
    // Research is live here: the page keeps reading while the run is open.
    assert.equal(live.isActive(fresh), true);
    assert.equal((await live.readLive('both.example'))!.identity.name, 'Live copy');
    // A bundled record is shown as saved and is never treated as running, even if it was saved mid-run.
    const snapshot = (await live.readLive('bundled.example'))!;
    assert.equal(snapshot.bundled, true);
    assert.equal(live.isActive({ ...snapshot, run: { ...snapshot.run, status: 'running', updatedAt: new Date().toISOString() } }), false);
    assert.equal(await live.readLive('other.example'), null);
    assert.equal(await live.readLive('missing.example'), null);
    // Portraits come from the store for live records and from the bundle for bundled ones.
    assert.deepEqual(await live.readPhoto('fresh.example', 'org-dl-ada'), { bytes: Buffer.from([0xff, 0xd8, 0x01]), type: 'image/jpeg' });
    assert.deepEqual(await live.readPhoto('bundled.example', 'grace'), { bytes: Buffer.from([0xff, 0xd8, 0xff]), type: 'image/jpeg' });
    assert.equal(await live.readPhoto('fresh.example', 'nobody'), null);
    // A page of portraits reads the record once, not once a portrait.
    reads.length = 0;
    for (let i = 0; i < 5; i++) await live.readPhoto('fresh.example', 'org-dl-ada');
    assert.equal(reads.filter((path) => path.endsWith('fresh.example.json')).length, 0);
    assert.equal(reads.filter((path) => path.endsWith('org-dl-ada.jpg')).length, 5);

    // A people list is shown as a list: grouped by the words in the title, with no placement for anyone.
    assert.equal(live.isPeopleList(fresh), true);
    assert.deepEqual(live.rowTitleGroups(fresh.orgChart.rows).map((group) => [group.label, group.rows.map((row) => row.name)]), [['Executive titles', ['Ada Lovelace']], ['Other titles', ['Katherine Johnson']]]);
    assert.equal(live.chartScope(fresh), '2 people');
    assert.equal(live.chartScope({ ...fresh, orgChart: { ...fresh.orgChart, truncated: true } }), '2 people, and the index may list more');
    assert.ok(live.liveSearchIndex(fresh).some((entry) => entry.title === 'Katherine Johnson' && entry.href === '/accounts/fresh.example/org'));

    // The agent is this deployment's own service, and only this project's server code can call it.
    assert.equal(live.agentUrl(), 'https://gtm-abc123.vercel.app');
    assert.deepEqual(await live.agentHeaders(), { 'content-type': 'application/json', authorization: 'Bearer ' + projectToken, 'x-vercel-protection-bypass': 'bypass-secret' });
    assert.match(live.agentProblem({ status: 401, body: null }), /Protection Bypass for Automation/);
    assert.equal(live.agentProblem({ status: 429, body: { ok: false, error: 'This server starts at most 25 research runs in 24 hours.' } }), 'This server starts at most 25 research runs in 24 hours.');
    assert.match(live.agentProblem(null), /research service is not answering/);

    // Without a store the same deployment is the read-only snapshot it always was.
    delete process.env.BLOB_READ_WRITE_TOKEN;
    assert.deepEqual([live.storeMode(), live.hosted()], ['snapshot', true]);
    assert.deepEqual((await live.listLive()).map((entry) => entry.domain).sort(), ['both.example', 'bundled.example']);
  } finally {
    process.chdir(cwd);
    for (const name of ['VERCEL', 'VERCEL_URL', 'BLOB_READ_WRITE_TOKEN', 'VERCEL_OIDC_TOKEN', 'VERCEL_AUTOMATION_BYPASS_SECRET']) delete process.env[name];
    Object.assign(process.env, before);
    live.setBlobReader(null);
  }
  // A local workspace never sends anything but the content type, and has no token to send.
  assert.deepEqual(await live.agentHeaders(), { 'content-type': 'application/json' });
  assert.equal(live.storeMode(), 'files');
});
