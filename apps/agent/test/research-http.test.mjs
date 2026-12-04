// The web app's path through Eve: POST a domain to the research route, let the durable session run the
// scripted pass against the stand-in Deepline CLI, and read the result from the account store.
// The agent is copied to a temporary directory first, so this never collides with a running `eve dev`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const app = fileURLToPath(new URL('..', import.meta.url));

// Starts a copy of the agent under `eve dev` with the given settings and stand-in providers.
async function startAgent(t, settings = {}) {
  const copy = mkdtempSync(join(tmpdir(), 'research-agent-'));
  // Everything the agent is built from: its modules, and the documents its tools embed as text (knowledge).
  for (const entry of ['agent', 'lib', 'knowledge', 'plays', 'test', 'package.json', 'tsconfig.json']) cpSync(join(app, entry), join(copy, entry), { recursive: true });
  symlinkSync(join(app, 'node_modules'), join(copy, 'node_modules'));
  const store = join(copy, 'accounts');
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise((done) => probe.close(done));

  const server = spawn('./node_modules/.bin/eve', ['dev', '--no-ui', '--no-default-extensions', '--host', '127.0.0.1', '--port', String(port)], {
    cwd: copy,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      EVE_TELEMETRY_DISABLED: '1',
      ACCOUNT_STORE_DIR: store,
      DEEPLINE_BIN: join(copy, 'test', 'fixtures', 'deepline-stub.mjs'),
      ZOOMINFO_ORG_CHART: 'off',
      RESEARCH_MODEL: 'scripted',
      ...settings,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  let log = '';
  for (const stream of [server.stdout, server.stderr]) stream.on('data', (data) => (log = (log + data).slice(-8000)));
  t.after(() => {
    try {
      process.kill(-server.pid, 'SIGTERM');
    } catch {
      /* Already exited. */
    }
  });
  const origin = 'http://127.0.0.1:' + port;
  const until = async (check, what) => {
    for (let i = 0; i < 300; i++) {
      const found = await check().catch(() => null);
      if (found) return found;
      if (server.exitCode !== null) break;
      await sleep(200);
    }
    assert.fail(what + '\n' + log);
  };
  const post = (domain, path = '/eve/v1/research') => fetch(origin + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ domain }) });
  const saved = (domain) => JSON.parse(readFileSync(join(store, domain + '.json'), 'utf8'));
  return { copy, store, origin, until, post, saved };
}

test('a posted domain runs as one durable session per account and fills the store', { timeout: 120000 }, async (t) => {
  const { origin, until, post, saved } = await startAgent(t);

  const state = await until(async () => (await fetch(origin + '/eve/v1/research')).json(), 'The agent did not start');
  assert.deepEqual([state.ok, state.mode, state.model], [true, 'scripted', 'Scripted pass (no model)']);
  // The server reports the limits it is running with, and nothing that could be a credential.
  assert.deepEqual(state.limits, { runsPerDay: 25, peopleMaxRows: 100, orgChartMaxRows: 1000, orgChartMaxRowsSet: null, orgChart: 'off', orgPhotoBatchesPerRun: null, orgPhotoGapLookups: 200, photoLookups: 12, emailLookups: 12, phoneLookups: 12 });
  assert.deepEqual([state.ready, state.store, state.providers.people, state.providers.photoPass], [true, 'files', 'off', 'in-process']);

  const refused = await post('not a domain');
  assert.equal(refused.status, 400);
  assert.match((await refused.json()).error, /not a company domain/);

  // Three requests land together. One starts the run and the others join it without starting another.
  const together = await Promise.all(['https://www.Example.com/about', 'example.com', 'EXAMPLE.com'].map((domain) => post(domain)));
  assert.deepEqual(together.map((response) => response.status).sort(), [200, 200, 202]);
  const receipts = await Promise.all(together.map((response) => response.json()));
  const receipt = receipts.find((body) => body.started);
  assert.equal(receipts.filter((body) => body.started).length, 1);
  assert.equal(receipt.domain, 'example.com');
  assert.ok(receipt.sessionId);

  const first = await until(async () => {
    const account = saved('example.com');
    return account.run.status !== 'running' && account;
  }, 'The first run did not settle');
  assert.equal(first.run.status, 'completed');
  assert.equal(first.run.mode, 'scripted');
  assert.equal(first.run.sessionId, receipt.sessionId);
  assert.equal(first.identity.name, 'Example Systems');
  assert.equal(Object.values(first.people).filter((person) => person.publishedAt).length, 4);
  assert.equal(first.orgChart.status, 'unavailable');
  assert.equal(first.recommendation.basis, 'scripted');
  // One run, so each of the three fixed searches ran once and contact lookups were bought once.
  assert.equal(first.history.length, 1);
  assert.equal(first.searches.length, 3);
  assert.deepEqual(first.run.lookups, { email: 4, phone: 4, photo: 4 });

  // A refresh continues the same session for the account and keeps what the page already has.
  const again = await (await post('example.com')).json();
  assert.equal(again.sessionId, receipt.sessionId);
  const second = await until(async () => {
    const account = saved('example.com');
    return account.run.kind === 'refresh' && account.run.status !== 'running' && account;
  }, 'The refresh did not settle');
  assert.equal(second.run.status, 'completed');
  assert.equal(second.history.length, 2);
  assert.equal(second.people['ada-lovelace'].publishedAt, first.people['ada-lovelace'].publishedAt);
});

// The way a deployed server works, on a local one: people come from Deepline's index instead of ZoomInfo,
// and the org chart photo pass is a workflow of its own that outlives the request and the run.
test('with no org chart provider the people come from Deepline, and photos finish in a durable pass', { timeout: 120000 }, async (t) => {
  const { copy, store, origin, until, post, saved } = await startAgent(t, {
    ORG_CHART_SOURCE: 'deepline',
    ORG_PHOTO_PASS: 'durable',
    DEEPLINE_STUB_PHOTOS: '1',
    NODE_OPTIONS: '--import ' + join(app, 'test', 'fixtures', 'photo-host-stub.mjs'),
  });
  const state = await until(async () => (await fetch(origin + '/eve/v1/research')).json(), 'The agent did not start');
  assert.deepEqual([state.ready, state.providers.people, state.providers.photoPass], [true, 'deepline', 'durable']);

  assert.equal((await post('example.com')).status, 202);
  const done = await until(async () => {
    const account = saved('example.com');
    return account.run.status !== 'running' && account.orgChart.photos?.status === 'done' && account;
  }, 'The run and its photo pass did not finish');
  assert.equal(done.run.status, 'completed');
  const chart = done.orgChart;
  assert.deepEqual([chart.status, chart.provider, chart.source, chart.rows.length], ['available', 'deepline', 'Deepline people index', 7]);
  // A list places no one: no department, no tier, and no reporting line anywhere.
  assert.ok(chart.rows.every((row) => row.department === '' && row.tier === undefined && row.subTier === undefined));
  assert.deepEqual(chart.reportingLines, []);
  assert.ok(Object.values(done.people).every((person) => person.org === undefined));
  // Each row is its own profile, so two people sharing a name each keep their own photo.
  const row = (id) => chart.rows.find((entry) => entry.id === id);
  assert.deepEqual(['dl-grace-hopper', 'dl-grace-hopper-2'].map((id) => row(id).photo.status), ['found', 'found']);
  assert.notEqual(row('dl-grace-hopper').photo.file, row('dl-grace-hopper-2').photo.file);
  assert.equal(row('dl-katherine-johnson').photo.status, 'found');
  assert.ok(existsSync(join(store, 'photos', 'example.com', row('dl-katherine-johnson').photo.file)));
  // Alan's row came without a photo. The durable pass asked once more, read his profile and settled it.
  assert.equal(row('dl-alan-turing').photo.status, 'found');
  assert.ok(row('dl-alan-turing').photo.tried.includes('contextdev_post_people_enrich'));
  assert.equal(chart.photos.worker, undefined);

  // That pass was launched inside the run, by the play, and counted on it: two follow-up lookups, no batch.
  assert.deepEqual([done.run.lookups.orgPhotoBatches, done.run.lookups.orgPhotoGaps], [undefined, 2]);

  // No HTTP route starts or carries on a photo pass. The one that used to answer here started a new pass
  // for any saved account with rows waiting, with a fresh budget and no run behind it. Put rows back in
  // waiting, as a paused pass would leave them, and ask as that route was asked: nothing is accepted,
  // nothing is looked up, and the record is exactly as it was.
  const file = join(store, 'example.com.json');
  const paused = saved('example.com');
  for (const entry of paused.orgChart.rows) delete entry.photo;
  paused.orgChart.photos = { status: 'paused', updatedAt: paused.updatedAt };
  writeFileSync(file, JSON.stringify(paused, null, 2));
  const before = readFileSync(file, 'utf8');
  const asked = await post('example.com', '/eve/v1/research/photos');
  assert.ok(asked.status >= 400, 'the photo route answered ' + asked.status);
  // Long enough for a pass to have marked itself and settled a row, had one been started.
  await sleep(3000);
  assert.equal(readFileSync(file, 'utf8'), before);
  assert.ok(copy);
});
