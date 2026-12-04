// The reporting tree from The Org, against stand-ins. Nothing here reaches The Org or Deepline: The Org's
// API is a replaced fetch answering with an invented company, and the Deepline CLI is the stub script.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ZOOMINFO_ORG_CHART', 'RESEARCH_MODEL', 'DEEPLINE_STUB_FAIL', 'DEEPLINE_STUB_PHOTOS', 'COMPANY_PEOPLE_PLAY', 'THE_ORG_API_KEY']) delete process.env[name];
Object.assign(process.env, {
  ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'org-tree-test-')), 'accounts'),
  DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'),
  // The roster is the people list, whose names the tree is joined to. Its photo pass is left to a worker.
  ORG_CHART_SOURCE: 'deepline',
  ORG_PHOTO_PASS: 'durable',
});

const { newRun, readAccount, updateAccount } = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const { fetchOrgTree, orgTreeEndpoint, parseOrgTree, theOrgRetry, theOrgStatus } = await import('../lib/theorg.ts');
// Retries pause for a millisecond here instead of half a second, and a server waiting on another's read
// looks again every few milliseconds instead of every second.
theOrgRetry.baseMs = 1;
research.treeClaim.pollMs = 5;

// A made-up key, built so it is not a literal anywhere, and the response The Org's request would carry.
const KEY = ['org', 'value', 'for', 'this', 'test'].join('-');
const position = (id, fullName, title, managerId) => ({ id, positionId: Number(id.slice(2)), fullName, title, managerId, section: 'orgChart', nodeType: 'position' });
const chart = {
  data: [
    position('p-3', 'Katherine Johnson', 'Staff Software Engineer', 'p-2'),
    position('p-1', 'Ada Lovelace', 'Chief Technology Officer', null),
    position('p-2', 'Grace Hopper', 'VP of Engineering', 'p-1'),
    // The same person as the roster's Alan Turing, perhaps. The name is not the same, so nothing says so.
    position('p-4', 'Alan M. Turing', 'Director of Platform', 'p-2'),
    position('p-5', 'Edsger Dijkstra', 'Head of Developer Productivity', 'p-1'),
    // A position with nobody named in it, and one whose manager the response does not hold.
    { ...position('p-6', undefined, 'Head of Design', 'p-1'), fullName: null },
    position('p-7', 'Hedy Lamarr', 'Advisor', 'p-99'),
    // Sent twice, from another section of the company's page, and with no id.
    position('p-3', 'Katherine Johnson', 'Staff Software Engineer', 'p-2'),
    { ...position('p-8', 'Vera Rubin', 'Board Member', null), section: 'board' },
    { fullName: 'Nobody Numbered', title: 'Engineer', managerId: 'p-1', section: 'orgChart' },
  ],
};
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const orgCalls = [];
let orgAnswer = () => Response.json(chart);
globalThis.fetch = async (url, init = {}) => {
  const { host, pathname, searchParams } = new URL(url);
  // The people list copies its photos as it is read. Any other host here is a photo host.
  if (host !== 'api.theorg.com') return new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } });
  orgCalls.push({ pathname, domain: searchParams.get('domain'), section: searchParams.get('section'), key: init.headers?.['X-Api-Key'], method: init.method, redirect: init.redirect });
  return orgAnswer();
};

const admit = (domain) => research.admitRun(domain, (kind) => newRun(kind, 'scripted', 'Scripted pass (no model)'), 900_000);
const start = async (domain) => assert.equal((await admit(domain)).admitted, true);
const stepFor = (account) => account.run.steps.find((step) => /^Read reporting lines/.test(step.label));
const joins = (account) => Object.fromEntries(account.orgTree.nodes.map((node) => [node.id, [node.personKey, node.rowId]]));
const treeSteps = (account) => account.run.steps.filter((step) => /^Read reporting lines/.test(step.label)).map((step) => step.status);
// For reads that overlap: wait for something to be so, and an answer held back until it is let go.
const until = async (ok) => {
  for (let tries = 0; !ok(); tries++) {
    assert.ok(tries < 1000, 'the request never went out');
    await new Promise((done) => setTimeout(done, 2));
  }
};
const gate = () => {
  let open;
  const shut = new Promise((done) => (open = done));
  return { open, shut };
};

test('a response becomes the positions it states, with every row it leaves out counted', () => {
  const { nodes, fetched } = parseOrgTree(chart);
  assert.deepEqual(nodes.map((node) => node.id), ['p-3', 'p-1', 'p-2', 'p-4', 'p-5', 'p-6', 'p-7']);
  assert.deepEqual(fetched, { returned: 10, kept: 7, unnamed: 1, repeated: 1, dropped: 2, tops: 1, unlinked: 1 });
  // A position is kept as given: its own id and number, its title, and the manager id it was sent with.
  assert.deepEqual(nodes[0], { id: 'p-3', positionId: 3, name: 'Katherine Johnson', title: 'Staff Software Engineer', managerId: 'p-2', nodeType: 'position' });
  assert.deepEqual([nodes[1].managerId, nodes[5].name, nodes[5].title, nodes[6].managerId], [null, undefined, 'Head of Design', 'p-99']);
  // A list sent bare is read the same way, and anything else is not an org chart.
  assert.equal(parseOrgTree(chart.data).nodes.length, 7);
  for (const body of [null, 'nope', {}, { data: 'nope' }, { error: 'not found' }]) assert.equal(parseOrgTree(body), null);
  assert.deepEqual(parseOrgTree({ data: [] }), { nodes: [], fetched: { returned: 0, kept: 0, unnamed: 0, repeated: 0, dropped: 0, tops: 0, unlinked: 0 } });
});

test('one read sends the key in a header only, retries a failing answer and takes a refusal as final', async () => {
  const env = { THE_ORG_API_KEY: KEY };
  const sent = [];
  const answering = (...answers) => async (url, init) => {
    sent.push({ url: String(url), init });
    const next = answers.length > 1 ? answers.shift() : answers[0];
    if (next instanceof Error) throw next;
    return next();
  };
  const read = (fetch, options = {}) => fetchOrgTree('example.com', { env, fetch, sleep: async () => undefined, ...options });

  // Without a key nothing is requested, and the status names the setting and never a value.
  assert.deepEqual(await fetchOrgTree('example.com', { env: {}, fetch: answering(() => Response.json(chart)) }), { status: 'unavailable', code: 'not_configured', detail: 'The Org is not set up on this server: THE_ORG_API_KEY is not set.', endpoint: orgTreeEndpoint('example.com'), attempts: 0 });
  assert.equal(sent.length, 0);
  assert.deepEqual([theOrgStatus({}), theOrgStatus(env).ready], [{ ready: false, via: 'THE_ORG_API_KEY is not set' }, true]);
  assert.ok(!JSON.stringify(theOrgStatus(env)).includes(KEY));

  const ok = await read(answering(() => Response.json(chart)));
  assert.deepEqual([ok.status, ok.nodes.length, ok.attempts, ok.endpoint], ['available', 7, 1, 'https://api.theorg.com/v1.2/companies/org-chart?domain=example.com&section=orgChart']);
  assert.equal(sent[0].url, ok.endpoint);
  assert.deepEqual([sent[0].init.method, sent[0].init.headers['X-Api-Key'], sent[0].init.redirect], ['GET', KEY, 'manual']);
  // The key is in the header and nowhere in the address saved as the tree's provenance.
  assert.ok(!ok.endpoint.includes(KEY) && !JSON.stringify(ok).includes(KEY));

  // A failing answer and a dropped connection are asked again. The third answer is the tree.
  sent.length = 0;
  const third = await read(answering(() => Response.json({ message: 'busy' }, { status: 503 }), new TypeError('fetch failed'), () => Response.json(chart)));
  assert.deepEqual([third.status, third.attempts, sent.length], ['available', 3, 3]);
  // After the last attempt the failure is what the provider said, with how many times it was asked.
  sent.length = 0;
  const down = await read(answering(() => Response.json({ message: 'upstream unavailable.' }, { status: 502 })));
  assert.deepEqual([down.status, down.code, down.attempts, sent.length], ['error', 'unreachable', 3, 3]);
  assert.equal(down.detail, 'The Org’s org-chart request returned 502: upstream unavailable, after 3 attempts.');
  const limited = await read(answering(() => new Response('slow down', { status: 429, headers: { 'retry-after': '1' } }), () => Response.json(chart)));
  assert.deepEqual([limited.status, limited.attempts], ['available', 2]);

  // What the provider decided is not asked twice: no chart, a refused key, a redirect, a malformed request.
  for (const [status, body, expected, code, wording] of [
    [404, { message: 'Company not found' }, 'unavailable', 'no_chart', /^The Org has no org chart for example\.com \(its API answered 404: Company not found\)\.$/],
    [401, { error: `Invalid API key ${KEY}` }, 'error', 'not_permitted', /^The Org refused this server’s key \(401: Invalid API key \[redacted\]\)\. Check THE_ORG_API_KEY\.$/],
    [302, null, 'error', 'redirected', /does not follow with its key/],
    [400, { error: { message: 'domain is required' } }, 'error', 'http_400', /returned 400: domain is required\.$/],
  ]) {
    sent.length = 0;
    const refused = await read(answering(() => Response.json(body, { status })));
    assert.deepEqual([refused.status, refused.code, refused.attempts, sent.length], [expected, code, 1, 1], String(status));
    assert.match(refused.detail, wording);
    assert.ok(!refused.detail.includes(KEY));
  }
  // An answer that is not an org chart, and one with no positions, are said to be that.
  assert.equal((await read(answering(() => Response.json({ ok: true })))).code, 'bad_response');
  assert.equal((await read(answering(() => new Response('<html>', { status: 200 })))).code, 'bad_response');
  const empty = await read(answering(() => Response.json({ data: [] })));
  assert.deepEqual([empty.status, empty.code], ['unavailable', 'empty']);

  // A run that is stopped is not a provider failure: the read ends there and nothing is retried.
  const controller = new AbortController();
  sent.length = 0;
  const stopped = async (url, init) => {
    sent.push({ url, init });
    controller.abort();
    throw new DOMException('This operation was aborted', 'AbortError');
  };
  await assert.rejects(read(stopped, { signal: controller.signal }), { name: 'AbortError' });
  assert.equal(sent.length, 1);
});

test('a position is joined only on a whole name that one position, one person and one row hold', () => {
  const person = (key, firstName, lastName) => ({ key, firstName, lastName });
  const row = (id, firstName, lastName, personKey) => ({ id, firstName, lastName, personKey });
  const node = (id, name, extra = {}) => ({ id, name, title: '', managerId: null, ...extra });
  const account = {
    people: Object.fromEntries(
      [person('zoe', 'Zoe', 'Muller'), person('cher', 'Cher', ''), person('sam-1', 'Sam', 'Lee'), person('sam-2', 'Sam', 'Lee'), person('kim', 'Kim', 'Park'), person('lou', 'Lou', 'Reed'), person('jo', 'Jo', 'March'), person('ann', 'Ann', 'Lister')].map((entry) => [entry.key, entry]),
    ),
    orgChart: {
      rows: [row('r-zoe', 'Zoe', 'Muller', 'zoe'), row('r-kim', 'Kim', 'Park'), row('r-ray-1', 'Ray', 'Eames'), row('r-ray-2', 'Ray', 'Eames'), row('r-amy', 'Amy', 'Johnson')],
    },
    orgTree: {
      nodes: [
        // Accents and case are not a difference in a name.
        node('n-zoe', 'Zoë  MÜLLER'),
        // One word is not a whole name.
        node('n-cher', 'Cher'),
        // Two people share the name, or two rows, or two positions: nobody is joined.
        node('n-sam', 'Sam Lee'),
        node('n-ray', 'Ray Eames'),
        node('n-lou-1', 'Lou Reed'),
        node('n-lou-2', 'Lou Reed'),
        // A person and a row with the name that were found to be different profiles.
        node('n-kim', 'Kim Park'),
        // A middle name or a short form is another name as far as anyone here can tell.
        node('n-jo', 'Jo Anne March'),
        // A row only, and a join left from an earlier read that no longer holds.
        node('n-amy', 'Amy Johnson'),
        node('n-ann', 'Annie Lister', { personKey: 'ann', rowId: 'r-gone' }),
        node('n-open', undefined),
      ],
    },
  };
  research.linkOrgTree(account);
  assert.deepEqual(joins(account), {
    'n-zoe': ['zoe', 'r-zoe'],
    'n-cher': [undefined, undefined],
    'n-sam': [undefined, undefined],
    'n-ray': [undefined, undefined],
    'n-lou-1': [undefined, undefined],
    'n-lou-2': [undefined, undefined],
    'n-kim': [undefined, undefined],
    'n-jo': [undefined, undefined],
    'n-amy': [undefined, 'r-amy'],
    'n-ann': [undefined, undefined],
    'n-open': [undefined, undefined],
  });
  // Nobody was added to or taken from the account, and no row was changed.
  assert.deepEqual([Object.keys(account.people).length, account.orgChart.rows.map((entry) => entry.personKey)], [8, ['zoe', undefined, undefined, undefined, undefined]]);
});

test('a run saves the tree beside the roster with where it came from, and adds nobody to the account', async () => {
  const domain = 'example.com';
  process.env.THE_ORG_API_KEY = KEY;
  await start(domain);
  await research.resolveAccount(domain);
  await research.findPeople(domain, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  await research.findPeople(domain, { question: 'Who evaluates developer tooling?', roles: ['Head of Developer Productivity'] });
  for (const key of ['ada-lovelace', 'edsger-dijkstra']) await research.publishPerson(domain, { key, relevance: 'Returned by a role search for engineering.' });
  const summary = await research.loadOrgChart(domain);
  // Reading the roster reads the roster. The Org is asked nothing until the tree is asked for, and the
  // roster's own answer says only that no tree is saved yet.
  assert.deepEqual([orgCalls.length, (await readAccount(domain)).orgTree, summary.reportingLines.status], [0, undefined, 'not_run']);
  assert.match(summary.reportingLines.note, /No reporting tree is saved/);
  assert.ok(!(await readAccount(domain)).run.steps.some((step) => /^Read reporting lines/.test(step.label)));
  const lines = await research.readReportingTree(domain);
  let account = await readAccount(domain);

  // The roster is read as before, and the tree is its own record with its own provenance.
  assert.deepEqual([account.orgChart.status, account.orgChart.provider, account.orgChart.rows.length], ['available', 'deepline', 7]);
  assert.deepEqual(account.orgChart.reportingLines, []);
  const tree = account.orgTree;
  assert.deepEqual([tree.status, tree.provider, tree.source, tree.origin, tree.attempts], ['available', 'theorg', 'The Org', 'api', 1]);
  assert.equal(tree.endpoint, 'https://api.theorg.com/v1.2/companies/org-chart?domain=example.com&section=orgChart');
  assert.ok(tree.checkedAt >= account.run.startedAt && tree.checkedAt === tree.triedAt);
  assert.deepEqual(tree.fetched, { returned: 10, kept: 7, unnamed: 1, repeated: 1, dropped: 2, tops: 1, unlinked: 1 });
  // Every manager is the one The Org gave, and none was made up for the position it gave none for.
  assert.deepEqual(Object.fromEntries(tree.nodes.map((node) => [node.id, node.managerId])), { 'p-3': 'p-2', 'p-1': null, 'p-2': 'p-1', 'p-4': 'p-2', 'p-5': 'p-1', 'p-6': 'p-1', 'p-7': 'p-99' });
  // One request, for this domain, with the key in its header. The key is nowhere in the record.
  assert.deepEqual(orgCalls, [{ pathname: '/v1.2/companies/org-chart', domain, section: 'orgChart', key: KEY, method: 'GET', redirect: 'manual' }]);
  assert.ok(!JSON.stringify(account).includes(KEY));

  // Ada is one person, one row and one position. Katherine is a row and Edsger a person. Two rows share
  // Grace's name, Alan is named differently, and two positions name nobody on the account.
  assert.deepEqual(joins(account), {
    'p-3': [undefined, 'dl-katherine-johnson'],
    'p-1': ['ada-lovelace', 'dl-ada-lovelace'],
    'p-2': [undefined, undefined],
    'p-4': [undefined, undefined],
    'p-5': ['edsger-dijkstra', undefined],
    'p-6': [undefined, undefined],
    'p-7': [undefined, undefined],
  });
  // The tree adds nobody: the people are the ones the role searches returned, and two are published.
  assert.deepEqual(Object.keys(account.people).sort(), ['ada-lovelace', 'edsger-dijkstra', 'grace-hopper']);
  assert.deepEqual(Object.values(account.people).filter((person) => person.publishedAt).map((person) => person.key).sort(), ['ada-lovelace', 'edsger-dijkstra']);
  // A position is not a row a person can be published from.
  await assert.rejects(research.publishPerson(domain, { orgRowId: 'p-3', relevance: 'On The Org’s chart.' }), /No org chart row has id p-3/);
  assert.equal((await readAccount(domain)).people['katherine-johnson'], undefined);

  // Activity says what was read, and the model is told the tree exists and is not its to extend.
  const step = stepFor(account);
  assert.deepEqual([step.label, step.status, step.source, step.detail], ['Read reporting lines for Example Systems', 'done', 'The Org', '7 positions, 5 reporting lines']);
  assert.deepEqual([summary.status, lines.status, lines.source, lines.positions], ['available', 'available', 'The Org', 7]);
  assert.match(lines.note, /not a list of candidates/);
  assert.equal(lines.nodes, undefined);

  // Asked again in the same run, by either agent, nothing is read twice. The roster's answer now says a tree is saved.
  const reread = await research.loadOrgChart(domain);
  assert.deepEqual([reread.reportingLines.status, reread.reportingLines.positions], ['available', 7]);
  assert.deepEqual(await research.readReportingTree(domain), lines);
  await research.loadOrgTree(domain);
  assert.equal(orgCalls.length, 1);
  assert.equal((await readAccount(domain)).run.steps.filter((entry) => /^Read reporting lines/.test(entry.label)).length, 1);

  // A join that stops being certain is withdrawn the next time the people change. Here a second person
  // with Edsger's name is on the account when another role search settles.
  await updateAccount(domain, (a) => {
    a.people['edsger-2'] = { ...a.people['edsger-dijkstra'], key: 'edsger-2', linkedinUrl: undefined, publishedAt: undefined };
  });
  await research.findPeople(domain, { question: 'Who uses it?', roles: ['Staff Software Engineer'] });
  account = await readAccount(domain);
  assert.deepEqual([joins(account)['p-5'], joins(account)['p-1']], [[undefined, undefined], ['ada-lovelace', 'dl-ada-lovelace']]);
  await updateAccount(domain, (a) => void delete a.people['edsger-2']);
  await research.settleRun(domain, 'completed');
});

test('a refresh that cannot read the tree keeps the one saved, with the date it was read', async () => {
  const domain = 'example.com';
  const before = (await readAccount(domain)).orgTree;
  const seen = orgCalls.length;

  // The provider fails on every attempt. The tree and its date stay, and the page is told why.
  orgAnswer = () => Response.json({ message: 'upstream unavailable' }, { status: 503 });
  assert.equal((await admit(domain)).run.kind, 'refresh');
  const note = await research.loadOrgTree(domain);
  // Asked again in the run, the failed read is the run's answer. It is not made, or paid for, a second time.
  assert.deepEqual(await research.loadOrgTree(domain), note);
  let account = await readAccount(domain);
  assert.equal(orgCalls.length - seen, 3);
  assert.deepEqual([note.status, account.orgTree.status, account.orgTree.nodes.length, account.orgTree.checkedAt, account.orgTree.attempts], ['available', 'available', 7, before.checkedAt, 3]);
  assert.ok(account.orgTree.triedAt > before.triedAt);
  assert.match(account.orgTree.detail, /^The latest read did not replace it: The Org’s org-chart request returned 503: upstream unavailable, after 3 attempts\. The tree shown was read on \d{4}-\d\d-\d\d\.$/);
  assert.deepEqual([stepFor(account).status, /after 3 attempts\. The tree already on the page was kept\.$/.test(stepFor(account).detail)], ['failed', true]);
  // The join worked out again on the kept tree is the one it had.
  assert.deepEqual(joins(account)['p-1'], ['ada-lovelace', 'dl-ada-lovelace']);
  await research.settleRun(domain, 'completed');

  // A server with no key reads nothing, keeps the tree and says so as the step's result.
  delete process.env.THE_ORG_API_KEY;
  await admit(domain);
  await research.readReportingTree(domain);
  account = await readAccount(domain);
  assert.equal(orgCalls.length - seen, 3);
  assert.deepEqual([account.orgTree.status, account.orgTree.nodes.length, account.orgTree.checkedAt], ['available', 7, before.checkedAt]);
  assert.match(account.orgTree.detail, /^Not read again: The Org is not set up on this server: THE_ORG_API_KEY is not set\. The tree shown was read on/);
  assert.equal(stepFor(account).status, 'skipped');
  await research.settleRun(domain, 'completed');

  // The next refresh that reaches The Org takes its answer as the tree: the person who left is gone.
  process.env.THE_ORG_API_KEY = KEY;
  orgAnswer = () => Response.json({ data: chart.data.filter((entry) => entry.id !== 'p-5') });
  await admit(domain);
  await research.loadOrgTree(domain);
  account = await readAccount(domain);
  assert.deepEqual([account.orgTree.nodes.length, account.orgTree.nodes.some((node) => node.id === 'p-5'), account.orgTree.detail, account.orgTree.checkedAt > before.checkedAt], [6, false, undefined, true]);
  // Edsger is still on the account and in the buying group. Only his place on the tree went with it.
  assert.ok(account.people['edsger-dijkstra'].publishedAt);
  await research.settleRun(domain, 'completed');
  orgAnswer = () => Response.json(chart);
});

test('an account saved before the tree existed gets one from a saved response, and nothing else on it changes', async () => {
  const domain = 'saved.example';
  // Researched on a server with no key for The Org: no call, a skipped step, and no tree.
  delete process.env.THE_ORG_API_KEY;
  const seen = orgCalls.length;
  await start(domain);
  await research.resolveAccount(domain);
  await research.findPeople(domain, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  await research.publishPerson(domain, { key: 'ada-lovelace', relevance: 'Leads engineering.' });
  await research.loadOrgChart(domain);
  await research.readReportingTree(domain);
  let account = await readAccount(domain);
  assert.deepEqual([account.orgTree.status, account.orgTree.nodes, account.orgTree.detail], ['unavailable', [], 'The Org is not set up on this server: THE_ORG_API_KEY is not set.']);
  assert.deepEqual([stepFor(account).status, stepFor(account).source], ['skipped', 'The Org']);
  // A read still marked as going when the run closes is recorded as not made.
  await updateAccount(domain, (a) => void (a.orgTree.status = 'pending'));
  await research.settleRun(domain, 'completed');
  assert.equal((await readAccount(domain)).orgTree.status, 'error');
  // As a record written before any of this: no tree field at all.
  await updateAccount(domain, (a) => void delete a.orgTree);

  const parsed = parseOrgTree(chart);
  const seed = { result: { status: 'available', ...parsed, endpoint: orgTreeEndpoint(domain), attempts: 0 }, from: { origin: 'file', file: 'saved-response.json', readAt: '2026-12-08T09:00:00.000Z' } };
  const before = await readAccount(domain);
  // Without `write` the outcome is shown and the record is exactly as it was.
  const dry = await research.seedOrgTree(domain, seed);
  assert.deepEqual([dry.written, dry.reason, dry.account.orgTree.nodes.length], [false, undefined, 7]);
  assert.deepEqual(await readAccount(domain), before);

  const wrote = await research.seedOrgTree(domain, { ...seed, write: true });
  assert.deepEqual([wrote.written, wrote.reason], [true, undefined]);
  account = await readAccount(domain);
  // Only the tree is new. Every person, row, contact detail, search and run is what it was.
  const rest = ({ orgTree, updatedAt, run, ...others }) => ({ ...others, run: { ...run, updatedAt: undefined } });
  assert.deepEqual(rest(account), rest(before));
  const tree = account.orgTree;
  assert.deepEqual([tree.status, tree.origin, tree.file, tree.checkedAt, tree.nodes.length, tree.endpoint], ['available', 'file', 'saved-response.json', '2026-12-08T09:00:00.000Z', 7, orgTreeEndpoint(domain)]);
  assert.ok(tree.seededAt >= before.updatedAt);
  assert.match(tree.detail, /^Seeded from a saved response of The Org’s org-chart request \(saved-response\.json\)\. No call was made/);
  assert.deepEqual(joins(account)['p-1'], ['ada-lovelace', 'dl-ada-lovelace']);
  // Nothing was asked of The Org at any point.
  assert.equal(orgCalls.length, seen);

  // It never makes an account, and it leaves a tree read later than the one offered unless told to replace it.
  const nobody = await research.seedOrgTree('nobody.example', { ...seed, write: true });
  assert.deepEqual([nobody.written, /^No saved account for nobody\.example/.test(nobody.reason), await readAccount('nobody.example')], [false, true, null]);
  const older = { ...seed, from: { ...seed.from, readAt: '2026-12-01T00:00:00.000Z' }, write: true };
  const kept = await research.seedOrgTree(domain, older);
  assert.deepEqual([kept.written, /already holds a tree read on 2026-12-08, later than this one \(2026-12-01\)\. Use --force/.test(kept.reason)], [false, true]);
  assert.equal((await readAccount(domain)).orgTree.checkedAt, '2026-12-08T09:00:00.000Z');
  assert.equal((await research.seedOrgTree(domain, { ...older, force: true })).written, true);
  assert.equal((await readAccount(domain)).orgTree.checkedAt, '2026-12-01T00:00:00.000Z');
  // A read that holds no positions is not a tree to save.
  const none = await research.seedOrgTree(domain, { result: { status: 'unavailable', code: 'empty', detail: 'No positions.', endpoint: orgTreeEndpoint(domain), attempts: 0 }, from: seed.from, write: true, force: true });
  assert.deepEqual([none.written, none.reason], [false, 'No positions.']);

  // While research is open the record is the run's, and the seed stands aside.
  await admit(domain);
  const open = await research.seedOrgTree(domain, { ...seed, write: true, force: true });
  assert.deepEqual([open.written, /^Research is open for saved\.example/.test(open.reason)], [false, true]);
  // That run, on a server that has the key, reads The Org when it is asked to, and the live tree takes the seeded one's place.
  process.env.THE_ORG_API_KEY = KEY;
  await research.readReportingTree(domain);
  await research.settleRun(domain, 'completed');
  account = await readAccount(domain);
  assert.deepEqual([account.orgTree.origin, account.orgTree.file, account.orgTree.seededAt, account.orgTree.detail], ['api', undefined, undefined, undefined]);
  assert.equal(orgCalls.length, seen + 1);
  delete process.env.THE_ORG_API_KEY;
});

test('callers in one run share a read, and a read that comes back after a later run has finished changes nothing', async () => {
  const domain = 'overlap.example';
  process.env.THE_ORG_API_KEY = KEY;
  const seen = orgCalls.length;
  const make = (kind) => newRun(kind, 'scripted', 'Scripted pass (no model)');

  // Two callers in the first run, one request. Its answer, three positions, is held back.
  await start(domain);
  const slow = gate();
  orgAnswer = () => slow.shut.then(() => Response.json({ data: chart.data.slice(0, 3) }));
  const [first, again] = [research.loadOrgTree(domain), research.loadOrgTree(domain)];
  await until(() => orgCalls.length > seen);

  // The run is given up as stopped and replaced. The read it left pending is recorded as not made, and
  // the new run makes its own instead of waiting on the one still out, then finishes.
  orgAnswer = () => Response.json(chart);
  const replaced = await research.admitRun(domain, make, 0);
  assert.deepEqual([replaced.admitted, replaced.run.kind, (await readAccount(domain)).orgTree.status], [true, 'refresh', 'error']);
  const newer = await research.loadOrgTree(domain);
  await research.settleRun(domain, 'completed');
  const kept = (await readAccount(domain)).orgTree;
  assert.deepEqual([newer.status, newer.positions, kept.nodes.length, orgCalls.length - seen], ['available', 7, 7, 2]);

  // The first run's answer arrives now. The finished run and its tree are as they were, and both of the
  // earlier callers are told what the record holds.
  slow.open();
  const late = await first;
  assert.deepEqual(await again, late);
  let account = await readAccount(domain);
  assert.deepEqual([late.positions, account.run.id, account.run.status, account.run.steps.filter((step) => /^Read reporting lines/.test(step.label)).map((step) => step.status)], [7, replaced.run.id, 'completed', ['done']]);
  assert.deepEqual(account.orgTree, kept);
  assert.equal(orgCalls.length - seen, 2);

  // A caller that is stopped does not take with it the caller that joined its read.
  const run = (await admit(domain)).run;
  const before = orgCalls.length;
  const controller = new AbortController();
  const stop = gate();
  orgAnswer = () =>
    stop.shut.then(() => {
      throw new DOMException('This operation was aborted', 'AbortError');
    });
  const stopped = research.loadOrgTree(domain, controller.signal);
  await until(() => orgCalls.length > before);
  const other = research.loadOrgTree(domain);
  await new Promise((done) => setTimeout(done, 20));
  orgAnswer = () => Response.json({ data: chart.data.filter((entry) => entry.id !== 'p-5') });
  controller.abort();
  stop.open();
  await assert.rejects(stopped, { name: 'AbortError' });
  assert.deepEqual([(await other).positions, orgCalls.length - before], [6, 2]);
  account = await readAccount(domain);
  assert.deepEqual([account.orgTree.nodes.length, account.orgTree.checkedAt > run.startedAt, account.orgTree.detail, account.run.treeRead], [6, true, undefined, undefined]);
  await research.settleRun(domain, 'completed');
  orgAnswer = () => Response.json(chart);
  delete process.env.THE_ORG_API_KEY;
});

test('servers working one run make one request between them, and a claim left behind is taken over', async () => {
  const domain = 'claimed.example';
  process.env.THE_ORG_API_KEY = KEY;
  // A second server: the same code loaded again, with its own memory of reads under way and the same store.
  const server = await import('../lib/research.ts?another-server');
  server.treeClaim.pollMs = 5;
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));

  // Both reach the read at the same moment. One claims it on the run and asks The Org. The other asks nothing.
  await start(domain);
  let seen = orgCalls.length;
  const slow = gate();
  orgAnswer = () => slow.shut.then(() => Response.json(chart));
  const both = [research.loadOrgTree(domain), server.loadOrgTree(domain)];
  await until(() => orgCalls.length > seen);
  await pause(40);
  let account = await readAccount(domain);
  assert.deepEqual([orgCalls.length - seen, account.orgTree.status, typeof account.run.treeRead.by, treeSteps(account)], [1, 'pending', 'string', ['running']]);
  slow.open();
  const [one, other] = await Promise.all(both);
  assert.deepEqual(other, one);
  account = await readAccount(domain);
  // One request, one step and one tree, and the claim is gone once the outcome is saved.
  assert.deepEqual([one.positions, orgCalls.length - seen, account.run.treeRead, treeSteps(account)], [7, 1, undefined, ['done']]);
  await Promise.all([research.loadOrgTree(domain), server.loadOrgTree(domain)]);
  assert.equal(orgCalls.length - seen, 1);
  await research.settleRun(domain, 'completed');

  // The same when the read fails. The failure is the run's answer for the server that waited as well: the
  // three attempts are one server's, and neither asks again in this run.
  await admit(domain);
  seen = orgCalls.length;
  const failing = gate();
  orgAnswer = () => failing.shut.then(() => Response.json({ message: 'upstream unavailable' }, { status: 503 }));
  const pair = [research.loadOrgTree(domain), server.loadOrgTree(domain)];
  await until(() => orgCalls.length > seen);
  failing.open();
  const [failed, waited] = await Promise.all(pair);
  assert.deepEqual(waited, failed);
  assert.match(failed.detail, /^The latest read did not replace it: .* after 3 attempts\./);
  await Promise.all([research.loadOrgTree(domain), server.loadOrgTree(domain)]);
  account = await readAccount(domain);
  assert.deepEqual([orgCalls.length - seen, account.orgTree.nodes.length, treeSteps(account)], [3, 7, ['failed']]);
  await research.settleRun(domain, 'completed');

  // A server that took the read and died leaves its claim on the run. While its read could still be
  // going the claim holds and nothing is asked. Past that it is taken over, and the tree is read once.
  const run = (await admit(domain)).run;
  seen = orgCalls.length;
  orgAnswer = () => Response.json(chart);
  const claimed = (ago) =>
    updateAccount(domain, (a) => {
      a.run.treeRead = { by: 'a-server-that-died', at: new Date(Date.now() - ago).toISOString() };
    });
  await claimed(research.treeClaim.staleMs - 5_000);
  const held = research.loadOrgTree(domain);
  await pause(40);
  assert.deepEqual([orgCalls.length - seen, treeSteps(await readAccount(domain))], [0, []]);
  await claimed(research.treeClaim.staleMs + 1_000);
  const taken = await held;
  account = await readAccount(domain);
  assert.deepEqual([taken.positions, taken.detail, orgCalls.length - seen, account.run.treeRead, account.orgTree.checkedAt > run.startedAt, treeSteps(account)], [7, undefined, 1, undefined, true, ['done']]);
  await research.settleRun(domain, 'completed');
  delete process.env.THE_ORG_API_KEY;
});
