// How the agent behaves as a deployed server, with stand-ins for everything outside it: the private Blob
// store is an in-memory map with versions, and Deepline is the stub CLI. Nothing here reaches Vercel,
// Deepline or ZoomInfo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), 'hosted-test-'));
for (const name of ['VERCEL', 'ZOOMINFO_ORG_CHART', 'RESEARCH_MODEL', 'ORG_CHART_SOURCE', 'ORG_PHOTO_PASS', 'DEEPLINE_API_KEY', 'ACCOUNT_STORE_PREFIX', 'BLOB_READ_WRITE_TOKEN', 'THE_ORG_API_KEY']) delete process.env[name];
Object.assign(process.env, {
  ACCOUNT_STORE: 'blob',
  // Set, so a write to the files by mistake would be visible below.
  ACCOUNT_STORE_DIR: join(scratch, 'accounts'),
  DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'),
  DEEPLINE_STUB_PHOTOS: '1',
  ORG_CHART_SOURCE: 'deepline',
  ORG_PHOTO_PASS: 'durable',
});

const store = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const deepline = await import('../lib/deepline.ts');
const { modelChoice } = await import('../lib/model.ts');
const { playSources } = await import('../lib/play-sources.ts');

// The Blob store: a document has a version, and a write that names a stale one is refused.
const blobs = new Map();
const stats = { reads: 0, writes: 0, refused: 0 };
let version = 0;
// Lets a test slip another writer in between a read and the write that follows it.
let beforeWrite = null;
store.setBlobClient({
  async read(path) {
    stats.reads++;
    const found = blobs.get(path);
    return found && typeof found.text === 'string' ? { text: found.text, version: found.version } : null;
  },
  async write(path, text, expected) {
    if (beforeWrite) await beforeWrite(path);
    const found = blobs.get(path);
    if ((found?.version ?? null) !== expected) return void stats.refused++ ?? false;
    blobs.set(path, { text, version: 'v' + ++version });
    stats.writes++;
    return true;
  },
  async put(path, bytes, contentType) {
    blobs.set(path, { bytes: Buffer.from(bytes), contentType, version: 'v' + ++version });
  },
  async list(prefix) {
    return [...blobs.keys()].filter((path) => path.startsWith(prefix));
  },
});
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
globalThis.fetch = async () => new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } });
const saved = (domain) => JSON.parse(blobs.get(`accounts/${domain}.json`).text);
const admit = (domain) => research.admitRun(domain, (kind) => store.newRun(kind, 'scripted', 'Scripted pass (no model)'), 900_000);

test('the store, the people source and the model follow where the server runs', () => {
  assert.equal(store.storeKind({}), 'files');
  assert.equal(store.storeKind({ VERCEL: '1' }), 'blob');
  // A token that happens to be in a local environment never sends local research to the hosted records.
  assert.equal(store.storeKind({ BLOB_READ_WRITE_TOKEN: 'token' }), 'files');
  assert.equal(store.storeKind({ ACCOUNT_STORE: 'blob' }), 'blob');
  assert.equal(store.blobPrefix({}), 'accounts');
  assert.equal(store.blobPrefix({ ACCOUNT_STORE_PREFIX: '/preview-accounts/' }), 'preview-accounts');

  // The ZoomInfo sign-in belongs to a person at a machine. A deployed server never uses it, even if asked.
  assert.equal(research.orgChartSource({}), 'zoominfo');
  assert.equal(research.orgChartSource({ ZOOMINFO_ORG_CHART: 'off' }), 'off');
  assert.equal(research.orgChartSource({ VERCEL: '1' }), 'deepline');
  assert.equal(research.orgChartSource({ VERCEL: '1', ORG_CHART_SOURCE: 'zoominfo' }), 'deepline');
  assert.equal(research.orgChartSource({ VERCEL: '1', ORG_CHART_SOURCE: 'off' }), 'off');
  assert.equal(research.photoPassMode({}), 'in-process');
  assert.equal(research.photoPassMode({ VERCEL: '1' }), 'durable');

  // A Vercel deployment reaches AI Gateway with the project's identity, so no key means the Gateway, not the scripted pass.
  assert.deepEqual([modelChoice({ VERCEL: '1' }).mode, modelChoice({ VERCEL: '1' }).provider], ['agent', 'gateway']);
  // That model is GPT-6.2 Sol, and the label a run record keeps says how it is asked to run.
  assert.equal(modelChoice({ VERCEL: '1' }).label, 'openai/gpt-6.2-sol via AI Gateway, medium reasoning, ultrafast tier');
  // A model named in the settings is used as named, with nothing added to it.
  assert.equal(modelChoice({ VERCEL: '1', RESEARCH_MODEL: 'anthropic/claude-opus-5.5' }).label, 'anthropic/claude-opus-5.5 via AI Gateway');
  // Naming OpenAI itself asks OpenAI on its key for the same model and settings, also on a deployment that can reach Gateway.
  const direct = modelChoice({ VERCEL: '1', RESEARCH_MODEL: 'openai:gpt-6.2-sol', OPENAI_API_KEY: 'test-only' });
  assert.deepEqual([direct.provider, direct.id, direct.label, direct.reasoning, direct.serviceTier], ['openai', 'gpt-6.2-sol', 'openai/gpt-6.2-sol, medium reasoning, ultrafast tier', 'medium', 'ultrafast']);
  assert.equal(modelChoice({}).mode, 'scripted');
});

test('a deployed server runs the packaged Deepline CLI with its API key, and says so plainly without one', async () => {
  const local = deepline.deeplineCommand({ PATH: '/usr/bin' });
  assert.deepEqual([local.command, local.prefix], ['deepline', []]);
  assert.throws(() => deepline.deeplineCommand({ VERCEL: '1' }), /DEEPLINE_API_KEY is not set/);
  assert.deepEqual(deepline.deeplineStatus({ VERCEL: '1' }), { ready: false, via: 'DEEPLINE_API_KEY is not set' });

  const hosted = deepline.deeplineCommand({ VERCEL: '1', DEEPLINE_API_KEY: 'dl-test-key', HOME: '/home/someone' });
  assert.equal(hosted.command, process.execPath);
  assert.match(hosted.prefix[0], /node_modules\/deepline\/dist\/cli\/index\.mjs$/);
  assert.ok(existsSync(hosted.prefix[0]));
  assert.deepEqual(hosted.prefix.slice(1), ['--maintenance', 'off']);
  // The key reaches the CLI through its environment and nowhere else, and the CLI's files go to the temporary directory.
  assert.equal(hosted.env.DEEPLINE_API_KEY, 'dl-test-key');
  assert.notEqual(hosted.env.HOME, '/home/someone');
  assert.ok(hosted.env.HOME.startsWith(tmpdir()));
  assert.ok(!JSON.stringify(deepline.deeplineStatus({ VERCEL: '1', DEEPLINE_API_KEY: 'dl-test-key' })).includes('dl-test-key'));
  assert.equal(deepline.deeplineStatus({ VERCEL: '1', DEEPLINE_API_KEY: 'dl-test-key' }).ready, true);

  // The plays travel inside the server, since a deployed function has no source tree to run them from.
  assert.deepEqual(Object.keys(playSources).sort(), ['company-people-photos.play.ts', 'company-people.play.ts', 'company-profile.play.ts', 'person-profile-photo.play.ts']);
  const cwd = process.cwd();
  process.chdir(scratch);
  try {
    const written = await deepline.playFile('company-people.play.ts');
    assert.ok(written.startsWith(tmpdir()) && existsSync(written));
    await assert.rejects(deepline.playFile('unknown.play.ts'), /was not found/);
  } finally {
    process.chdir(cwd);
  }
});

test('research on a server fills the hosted store, lists real people and places no one', async () => {
  const { admitted } = await admit('example.com');
  assert.equal(admitted, true);
  // The record exists the moment the run is admitted, before any lookup: the page has something to open.
  assert.deepEqual([saved('example.com').run.status, saved('example.com').identity.status], ['running', 'pending']);
  await research.runScriptedPass('example.com');
  await research.settleRun('example.com', 'completed');

  const account = saved('example.com');
  assert.equal(account.run.status, 'completed');
  assert.equal(account.identity.name, 'Example Systems');
  const chart = account.orgChart;
  assert.deepEqual([chart.status, chart.provider, chart.source, chart.rows.length, chart.totalReported], ['available', 'deepline', 'Deepline people index', 7, 9]);
  // A match is not an employee. Each row says what the index returned about the position at the domain:
  // on the staff, holding another affiliation while their main job is elsewhere, or only matched.
  const employment = (id) => chart.rows.find((row) => row.id === id).employment;
  assert.deepEqual(chart.rows.map((row) => [row.name, row.employment.status]), [['Ada Lovelace', 'current'], ['Grace Hopper', 'current'], ['Grace Hopper', 'current'], ['Alan Turing', 'current'], ['Katherine Johnson', 'current'], ['Vera Rubin', 'affiliated'], ['Mary Jackson', 'unconfirmed']]);
  // The index marks Ada's position as her main one. Grace's is her only one. Alan holds two, and the title his profile leads with is the one here.
  assert.match(employment('dl-ada-lovelace').detail, /marks it as this person’s main position/);
  assert.match(employment('dl-grace-hopper').detail, /as this person’s only current position/);
  assert.match(employment('dl-alan-turing').detail, /the title the profile leads with\. 1 other current position is listed/);
  assert.deepEqual([employment('dl-ada-lovelace').function, employment('dl-ada-lovelace').seniority, employment('dl-ada-lovelace').since], ['Engineering', 'CXO', '2024-03-01']);
  // The investor is confirmed as affiliated and is not staff, by where her main position sits and not by the word in her title.
  assert.match(employment('dl-vera-rubin').detail, /“Investor” at example\.com, since 2024-03-01 and marks it as not this person’s main position \(the profile leads with “General Partner”\)\. 2 other current positions are listed/);
  assert.equal(chart.rows.find((row) => row.id === 'dl-vera-rubin').title, 'General Partner');
  assert.match(employment('dl-mary-jackson').detail, /returned no position to confirm it/);
  // What the company does comes from its own lookup, in the provider's words, with where it came from.
  assert.deepEqual([account.identity.description, account.identity.summary, account.identity.descriptionSource], ['Example Systems builds scheduling software that hospitals use to plan operating theatres and staff rotas.', 'Scheduling software for hospitals.', 'PredictLeads company record']);
  // No department, tier or reporting line for anyone, and no placement copied onto a person.
  assert.ok(chart.rows.every((row) => row.department === '' && row.tier === undefined));
  assert.deepEqual(chart.reportingLines, []);
  assert.ok(Object.values(account.people).every((person) => person.org === undefined));
  // A row and the looked-up person with the same name are linked, so the page shows one person.
  assert.equal(chart.rows.find((row) => row.id === 'dl-ada-lovelace').personKey, 'ada-lovelace');
  // The list's photos were copied into the store as it was read. Alan's row had none and waits for the pass.
  assert.equal(chart.rows.find((row) => row.id === 'dl-katherine-johnson').photo.status, 'found');
  assert.ok(blobs.get('accounts/photos/example.com/org-dl-katherine-johnson.jpg').bytes.equals(jpeg));
  assert.equal(blobs.get('accounts/photos/example.com/org-dl-katherine-johnson.jpg').contentType, 'image/jpeg');
  assert.equal(chart.rows.find((row) => row.id === 'dl-alan-turing').photo.status, 'missing');
  // The pass is left to the durable worker, so nothing was started in this process.
  assert.equal(chart.photos, undefined);
  // Published people have portraits in the store too.
  assert.ok(blobs.get('accounts/photos/example.com/ada-lovelace.jpg'));
  // Nothing was written to the local files.
  assert.equal(existsSync(join(scratch, 'accounts')), false);
  assert.deepEqual(await store.listDomains(), ['example.com']);

  // A person the list returned can be published from it, with what the list actually says as the evidence.
  await admit('example.com');
  const published = await research.publishPerson('example.com', { orgRowId: 'dl-katherine-johnson', relevance: 'A staff engineer who would use a coding agent day to day.' });
  const katherine = saved('example.com').people[published.key];
  assert.deepEqual([katherine.source, katherine.linkedinUrl, katherine.org], ['Deepline people index', 'https://www.linkedin.com/in/katherine-johnson', undefined]);
  assert.match(katherine.evidence.company[0], /The index lists “Staff Software Engineer” at example\.com, since 2024-03-01 and marks it as this person’s main position/);
  // Someone the index does not confirm on the staff cannot be published on the list's word alone.
  await assert.rejects(research.publishPerson('example.com', { orgRowId: 'dl-vera-rubin', relevance: 'An investor in the company.' }), /cannot be published from the people list alone\. The index shows a position at this company while their main position is elsewhere/);
  await assert.rejects(research.publishPerson('example.com', { orgRowId: 'dl-mary-jackson', relevance: 'Leads operations.' }), /returned no position to confirm it/);
  assert.ok(!saved('example.com').people['vera-rubin'] && !saved('example.com').people['mary-jackson']);
  // Two rows share Grace's name. Only the one with her own profile is joined to the person the role search found.
  assert.deepEqual(saved('example.com').orgChart.rows.filter((row) => row.name === 'Grace Hopper').map((row) => [row.id, row.personKey]), [['dl-grace-hopper', 'grace-hopper'], ['dl-grace-hopper-2', undefined]]);
  // The model is told which rows are staff before it publishes anyone from the list.
  const summary = await research.loadOrgChart('example.com');
  assert.match(summary.note, /A match is not an employee/);
  assert.deepEqual(summary.rows.filter((row) => row.employment !== 'current').map((row) => [row.name, row.employment]), [['Vera Rubin', 'affiliated'], ['Mary Jackson', 'unconfirmed']]);
  // That read did not ask for the list's photos, so none was copied, and it says what was passed up.
  assert.deepEqual([summary.listedPhotos.offered, summary.listedPhotos.copied], [5, 0]);

  // The photo pass over the rows is the caller's to launch. On a server it is a durable worker's to
  // finish, so a caller with no way to start one starts nothing and says so.
  const unable = await research.enrichRosterPhotos('example.com');
  assert.deepEqual([unable.launched, /durable worker/.test(unable.note), saved('example.com').orgChart.photos], [false, true, undefined]);
  // A caller that can start one hands it what this run has left to spend, and the run it is counted on.
  const grants = [];
  const launched = await research.enrichRosterPhotos('example.com', {
    durable: async (domain, grant) => {
      grants.push([domain, grant]);
      return { started: true, runId: 'wrun_fake' };
    },
  });
  assert.deepEqual([launched.launched, launched.waiting, launched.followUps, launched.pass], [true, 0, 2, 'not_started']);
  assert.deepEqual(grants, [['example.com', { maxBatches: null, gapLookups: 200, runId: saved('example.com').run.id }]]);
  await research.settleRun('example.com', 'completed');
});

test('the durable photo pass works in slices that pick up where the last one stopped', async () => {
  const worker = 'wrun_test';
  // A slice already out of time starts nothing and leaves every row as it was.
  const none = await research.enrichOrgPhotos('example.com', { worker, gapLookups: 30, deadlineAt: Date.now() - 1 });
  assert.deepEqual([none.batches, none.gaps, none.gapsLeft], [0, 0, 2]);
  assert.equal(saved('example.com').orgChart.photos.status, 'running');
  assert.equal(saved('example.com').orgChart.photos.worker, worker);
  // While that pass is alive, a second one leaves the account to it and looks nothing up.
  const other = await research.enrichOrgPhotos('example.com', { worker: 'wrun_other', gapLookups: 30, deadlineAt: Date.now() + 60_000 });
  assert.deepEqual([other.yielded, other.batches], [true, 0]);
  assert.equal(saved('example.com').orgChart.photos.worker, worker);

  const slice = await research.enrichOrgPhotos('example.com', { worker, gapLookups: 30, deadlineAt: Date.now() + 60_000 });
  assert.deepEqual([slice.gaps, slice.gapsLeft, slice.waiting], [2, 0, 0]);
  // Still marked as going: the worker, not the slice, decides when the pass is over.
  assert.equal(saved('example.com').orgChart.photos.status, 'running');
  await research.finishOrgPhotoPass('example.com', worker);
  const chart = saved('example.com').orgChart;
  assert.deepEqual([chart.photos.status, chart.photos.worker], ['done', undefined]);
  assert.equal(chart.rows.find((row) => row.id === 'dl-alan-turing').photo.status, 'found');
  // Two people sharing a name each kept their own photo: each row is its own profile.
  assert.deepEqual(chart.rows.filter((row) => row.name === 'Grace Hopper').map((row) => row.photo.status), ['found', 'found']);
  assert.deepEqual(research.orgPhotoWork(saved('example.com'), 200), { waiting: 0, gaps: 0 });
});

test('writers on different server instances never lose each other’s changes', async () => {
  await admit('race.example');
  // Fifty lookups settle at once in this instance. They are saved together in a handful of writes.
  const before = stats.writes;
  await Promise.all(Array.from({ length: 50 }, (_, i) => research.recordGap('race.example', `Open question number ${i}?`, 'Searched without enough evidence.')));
  assert.equal(saved('race.example').gaps.length, 50);
  assert.ok(stats.writes - before <= 5, `${stats.writes - before} writes for 50 changes`);

  // Another instance writes between this one's read and its write, three times over. Each refused write
  // is read again and reapplied, so both sets of changes are in the record at the end.
  let intrusions = 3;
  const refusedBefore = stats.refused;
  beforeWrite = async (path) => {
    if (!path.endsWith('race.example.json') || intrusions-- <= 0) return;
    const found = blobs.get(path);
    const account = JSON.parse(found.text);
    account.gaps.push({ at: new Date().toISOString(), question: 'From another instance ' + intrusions, reason: 'Written between a read and a write.' });
    blobs.set(path, { text: JSON.stringify(account), version: 'v' + ++version });
  };
  await research.recordGap('race.example', 'Who approves engineering tooling spend?', 'No source names an approver.');
  beforeWrite = null;
  const gaps = saved('race.example').gaps.map((gap) => gap.question);
  assert.equal(gaps.length, 54);
  assert.equal(gaps.filter((question) => question.startsWith('From another instance')).length, 3);
  assert.ok(gaps.includes('Who approves engineering tooling spend?'));
  assert.equal(stats.refused - refusedBefore, 3);

  // A change that reports back to its caller is counted once, however many times it had to be applied.
  await research.settleRun('race.example', 'completed');
  let lost = 2;
  beforeWrite = async (path) => {
    if (!path.endsWith('race.example.json') || lost-- <= 0) return;
    const found = blobs.get(path);
    blobs.set(path, { text: found.text, version: 'v' + ++version });
  };
  const again = await admit('race.example');
  beforeWrite = null;
  assert.equal(again.admitted, true);
  assert.equal(saved('race.example').history.length, 1);
  assert.equal(saved('race.example').run.kind, 'refresh');

  // Two instances start the same new account at the same moment. One record is made and one run admitted.
  let raced = false;
  beforeWrite = async (path) => {
    if (!path.endsWith('twice.example.json') || raced) return;
    raced = true;
    blobs.set(path, { text: JSON.stringify(store.emptyAccount('twice.example', { ...store.newRun('first', 'scripted', 'Scripted pass (no model)'), status: 'running' })), version: 'v' + ++version });
  };
  const second = await admit('twice.example');
  beforeWrite = null;
  assert.equal(second.admitted, false);
  assert.equal(saved('twice.example').run.kind, 'first');
  // A failing change rejects only its own caller and leaves the others' work saved.
  const results = await Promise.allSettled([
    research.recordGap('race.example', 'Saved beside a failing change?', 'It should be kept.'),
    store.updateAccount('race.example', () => {
      throw new Error('this change fails');
    }),
    store.updateAccount('nobody.example', () => undefined),
  ]);
  assert.deepEqual(results.map((result) => result.status), ['fulfilled', 'rejected', 'rejected']);
  assert.match(results[2].reason.message, /No account record for nobody\.example/);
  assert.ok(saved('race.example').gaps.some((gap) => gap.question === 'Saved beside a failing change?'));
});

test('a server keeps a chart ZoomInfo placed people in, instead of replacing it with a list of names', async () => {
  // An account researched on a local machine and copied to the hosted store, as vercel.com and resend.com were.
  const run = { ...store.newRun('first', 'agent', 'anthropic/claude-opus-5.5'), status: 'completed', finishedAt: '2026-12-07T12:00:00.000Z' };
  const seeded = store.emptyAccount('seeded.example', run);
  seeded.identity = { status: 'resolved', source: 'Deepline company-to-info', name: 'Seeded Systems', checkedAt: '2026-12-07T11:00:00.000Z' };
  seeded.orgChart = {
    status: 'available',
    source: 'ZoomInfo org chart',
    checkedAt: '2026-12-07T11:30:00.000Z',
    company: { id: '77', name: 'Seeded Systems', website: 'seeded.example' },
    totalReported: 2,
    rows: [
      { id: 'zi-1', name: 'Ada Lovelace', firstName: 'Ada', lastName: 'Lovelace', title: 'Chief Technology Officer', department: 'C-Suite', tier: 1, subTier: 1, photo: { status: 'found', file: 'org-zi-1.jpg', checkedAt: '2026-12-07T11:40:00.000Z' } },
      { id: 'zi-2', name: 'Grace Hopper', firstName: 'Grace', lastName: 'Hopper', title: 'VP of Engineering', department: 'Engineering & Technical', tier: 1, subTier: 2 },
    ],
    photos: { status: 'paused', updatedAt: '2026-12-07T11:45:00.000Z' },
    reportingLines: [],
  };
  blobs.set('accounts/seeded.example.json', { text: JSON.stringify(seeded), version: 'v' + ++version });

  const { admitted, run: refresh } = await admit('seeded.example');
  assert.deepEqual([admitted, refresh.kind], [true, 'refresh']);
  const summary = await research.loadOrgChart('seeded.example');
  const chart = saved('seeded.example').orgChart;
  // Departments, tiers and saved portraits are all still there, and the page says the chart was not read again.
  assert.deepEqual(chart.rows.map((row) => [row.id, row.department, row.tier]), [['zi-1', 'C-Suite', 1], ['zi-2', 'Engineering & Technical', 1]]);
  assert.equal(chart.rows[0].photo.file, 'org-zi-1.jpg');
  assert.equal(chart.provider, undefined);
  assert.match(chart.detail, /Kept as read from ZoomInfo on 2026-12-07\. This server has no ZoomInfo credential/);
  assert.equal(summary.provider, 'ZoomInfo org chart');
  const step = saved('seeded.example').run.steps.find((entry) => entry.label === 'Keep the saved org chart');
  assert.deepEqual([step.status, step.source], ['skipped', 'ZoomInfo org chart']);
  // The rows still waiting for a photo are the durable pass's to finish.
  assert.deepEqual(research.orgPhotoWork(saved('seeded.example'), 0), { waiting: 1, gaps: 0 });
  await research.settleRun('seeded.example', 'completed');
});

test('runs are counted across accounts, for the daily limit', async () => {
  // example.com ran twice, race.example twice, twice.example once (still open), seeded.example once here.
  const day = await research.runsStartedSince(Date.now() - 24 * 60 * 60_000);
  assert.equal(day, 6);
  assert.equal(await research.runsStartedSince(Date.now() + 60_000), 0);
});

// The failure seen on the first hosted run. The real store answers a GET of a compressed record with a
// weak validator, W/"hash", and compares writes against the strong one, "hash". Records under about a
// kilobyte are not compressed, so the first write after admission worked and every one after it was refused.
test('a record large enough to be compressed in transit can still be written after it is read', async () => {
  // The SDK as the real private store behaves, reproduced from it: strong versions everywhere except a GET
  // of a body over 1 KB, and a conditional write that only accepts the strong form.
  class BlobPreconditionFailedError extends Error {}
  const objects = new Map();
  const calls = { ifMatch: [], refused: 0 };
  let serial = 0;
  const sdk = {
    BlobPreconditionFailedError,
    async get(path) {
      const found = objects.get(path);
      if (!found) return null;
      const etag = found.body.length > 1024 ? 'W/' + found.etag : found.etag;
      return { statusCode: 200, stream: new Response(found.body).body, blob: { etag } };
    },
    async put(path, body, options) {
      const found = objects.get(path);
      if (options.ifMatch !== undefined) {
        calls.ifMatch.push(options.ifMatch);
        if (!found || found.etag !== options.ifMatch) {
          calls.refused++;
          throw new BlobPreconditionFailedError('Precondition failed: ETag mismatch.');
        }
      } else if (found && !options.allowOverwrite) throw new Error('This blob already exists, use `allowOverwrite: true` if you want to overwrite it.');
      objects.set(path, { body: String(body), etag: `"hash${++serial}"` });
      return {};
    },
    async list({ prefix }) {
      return { blobs: [...objects.keys()].filter((path) => path.startsWith(prefix)).map((pathname) => ({ pathname })), hasMore: false };
    },
  };
  assert.equal(store.writeVersion('W/"abc123"'), '"abc123"');
  assert.equal(store.writeVersion('"abc123"'), '"abc123"');
  assert.equal(store.writeVersion(' w/"abc123" '), '"abc123"');

  store.setBlobClient(store.blobClientFor(sdk, 'test-token'));
  try {
    // Admission writes a small record, read back with a strong version. The step that follows makes it larger.
    const { admitted, run } = await admit('compressed.example');
    assert.equal(admitted, true);
    const settle = await store.startStep('compressed.example', 'Resolve the company for compressed.example', 'Deepline company-to-info');
    await store.updateAccount('compressed.example', (account) => {
      account.identity = { status: 'error', source: 'Deepline company-to-info', detail: 'x'.repeat(8000), checkedAt: store.now() };
    });
    const body = objects.get('accounts/compressed.example.json').body;
    assert.ok(body.length > 7000);
    assert.match((await sdk.get('accounts/compressed.example.json')).blob.etag, /^W\/"hash\d+"$/);

    // Every later write is a read of that compressed record followed by a conditional write. This is the
    // step settling and the run closing, the two writes that never landed.
    await settle('failed', 'The provider paused the play.');
    await research.settleRun('compressed.example', 'failed', { error: 'The turn failed.', runId: run.id });
    for (let i = 0; i < 5; i++) await research.recordGap('compressed.example', `Open question number ${i}?`, 'Still open after this run.');

    const after = JSON.parse(objects.get('accounts/compressed.example.json').body);
    assert.deepEqual([after.run.status, after.run.steps[0].status, after.history.length, after.gaps.length], ['failed', 'failed', 1, 5]);
    // Writes stayed conditional, each named the strong version, and none was refused.
    assert.ok(calls.ifMatch.length >= 8);
    assert.ok(calls.ifMatch.every((version) => /^"hash\d+"$/.test(version)), calls.ifMatch.join(' '));
    assert.equal(calls.refused, 0);

    // The condition still does its job: a write that names a version someone else has replaced is refused.
    const client = store.blobClientFor(sdk, 'test-token');
    const read = await client.read('accounts/compressed.example.json');
    assert.match(read.version, /^"hash\d+"$/);
    await research.recordGap('compressed.example', 'Written by another instance?', 'After the read above.');
    assert.equal(await client.write('accounts/compressed.example.json', read.text, read.version), false);
    assert.equal(calls.refused, 1);
    assert.ok(JSON.parse(objects.get('accounts/compressed.example.json').body).gaps.some((gap) => gap.question === 'Written by another instance?'));
    // A refresh of the same account, the resume path, is admitted and written too.
    const again = await admit('compressed.example');
    assert.deepEqual([again.admitted, again.run.kind], [true, 'refresh']);
    await research.settleRun('compressed.example', 'completed', { runId: again.run.id });
    assert.equal(JSON.parse(objects.get('accounts/compressed.example.json').body).history.length, 2);
  } finally {
    store.setBlobClient(null);
  }
});
