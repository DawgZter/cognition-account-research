// What changes between releases of a deployed agent, and what a failed provider call says. Stand-ins only:
// the store is a temporary folder and Deepline is the stub CLI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
for (const name of ['VERCEL', 'VERCEL_DEPLOYMENT_ID', 'VERCEL_URL', 'ACCOUNT_STORE', 'ZOOMINFO_ORG_CHART', 'RESEARCH_MODEL', 'ORG_CHART_SOURCE', 'ORG_PHOTO_PASS', 'DEEPLINE_API_KEY', 'DEEPLINE_STUB_FAIL', 'DEEPLINE_STUB_FAIL_STDERR', 'PROFILE_PHOTO_PLAY', 'COMPANY_PHOTOS_PLAY', 'COMPANY_PEOPLE_PLAY', 'DEEPLINE_ALLOW_PLAY_FILES', 'THE_ORG_API_KEY']) delete process.env[name];
Object.assign(process.env, { ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'release-test-')), 'accounts'), DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'), ORG_CHART_SOURCE: 'deepline', ORG_PHOTO_PASS: 'durable' });

const { domainOfAddress, releaseId, sessionAddress } = await import('../lib/domain.ts');
const store = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const deepline = await import('../lib/deepline.ts');
const admit = (domain) => research.admitRun(domain, (kind) => store.newRun(kind, 'agent', 'test model'), 900_000);

test('an account’s session is addressed by its domain locally and by domain and deployment when deployed', () => {
  // Local: the domain alone, so a refresh continues the session that researched the account.
  assert.equal(sessionAddress('paper.design', {}), 'paper.design');
  assert.equal(releaseId({ VERCEL_DEPLOYMENT_ID: 'dpl_abc' }), '');
  // Deployed: one address a release. A refresh within a release reuses it, and a new release gets its own,
  // so the run happens on the code and settings of the deployment that admitted it.
  const older = { VERCEL: '1', VERCEL_DEPLOYMENT_ID: 'dpl_Cox1' };
  const newer = { VERCEL: '1', VERCEL_DEPLOYMENT_ID: 'dpl_Gi72' };
  assert.equal(sessionAddress('paper.design', older), 'paper.design@dpl_Cox1');
  assert.equal(sessionAddress('paper.design', older), sessionAddress('paper.design', older));
  assert.notEqual(sessionAddress('paper.design', older), sessionAddress('paper.design', newer));
  // Without a deployment id the deployment's own address stands in, reduced to safe characters.
  assert.equal(sessionAddress('paper.design', { VERCEL: '1', VERCEL_URL: 'gtm-research-9x2k.vercel.app' }), 'paper.design@gtm-research-9x2k-vercel-app');
  assert.equal(releaseId({ VERCEL: '1', VERCEL_DEPLOYMENT_ID: ' dpl_a/b@c ' }), 'dpl_a-b-c');
  assert.equal(sessionAddress('paper.design', { VERCEL: '1' }), 'paper.design');

  // Every form of address leads back to the one account record, stored under the domain alone.
  for (const address of ['paper.design', 'paper.design@dpl_Cox1', 'paper.design@dpl_Gi72', 'paper.design@gtm-research-9x2k-vercel-app', 'paper%2Edesign@dpl_Gi72']) assert.equal(domainOfAddress(address), 'paper.design', address);
  // The part after the "@" is never read as the account, and nothing else passes as one.
  for (const address of ['dpl_Gi72', '@dpl_Gi72', 'someone@paper.design', 'not a domain@dpl_Gi72', '../paper.design@dpl_Gi72', '', undefined, 42]) assert.notEqual(domainOfAddress(address), 'dpl_Gi72');
  for (const address of ['dpl_Gi72', '@dpl_Gi72', 'not a domain@dpl_Gi72', '../paper.design@dpl_Gi72', '', undefined, 42]) assert.equal(domainOfAddress(address), null);
  assert.equal(domainOfAddress('someone@paper.design'), null);
});

test('a turn that ends late on an earlier release cannot close the run a newer release started', async () => {
  // The earlier release's run, in its own session.
  const first = await admit('paper.design');
  await store.updateAccount('paper.design', (account) => void (account.run.sessionId = 'wrun_old'));
  // It stops reporting. After a new release, Refresh replaces it with a run in a new session.
  const second = await research.admitRun('paper.design', (kind) => store.newRun(kind, 'agent', 'test model'), 0);
  assert.deepEqual([second.admitted, second.run.kind, second.run.id !== first.run.id], [true, 'refresh', true]);
  const open = async () => (await store.readAccount('paper.design')).run;

  // The old turn ends now, naming its own run. The newer run stays open, whether or not its session is recorded yet.
  await research.settleRun('paper.design', 'failed', { runId: first.run.id, sessionId: 'wrun_old', error: 'The old turn failed.' });
  assert.deepEqual([(await open()).id, (await open()).status, (await open()).error], [second.run.id, 'running', undefined]);
  await store.updateAccount('paper.design', (account) => void (account.run.sessionId = 'wrun_new'));
  await research.settleRun('paper.design', 'completed', { runId: first.run.id, sessionId: 'wrun_old', summary: 'Old summary.' });
  // A session that never learned its run id is held to the session the run is recorded against.
  await research.settleRun('paper.design', 'cancelled', { sessionId: 'wrun_old' });
  assert.deepEqual([(await open()).id, (await open()).status, (await open()).summary], [second.run.id, 'running', undefined]);

  // The newer release's own turn closes it, once.
  await research.settleRun('paper.design', 'completed', { runId: second.run.id, sessionId: 'wrun_new', summary: 'Done.' });
  const account = await store.readAccount('paper.design');
  assert.deepEqual([account.run.status, account.run.summary], ['completed', 'Done.']);
  // The record is one page across both releases: both runs are in its history, under the domain alone.
  assert.deepEqual(account.history.map((run) => run.id), [second.run.id, first.run.id]);
  assert.deepEqual(await store.listDomains(), ['paper.design']);
  // A turn with nothing to name still closes whichever run is open, as on a local server.
  const third = await admit('paper.design');
  await research.settleRun('paper.design', 'cancelled');
  assert.deepEqual([(await open()).id, (await open()).status], [third.run.id, 'cancelled']);
});

test('a deployed worker runs saved plays only, and never sends play code', async () => {
  const hosted = { VERCEL: '1', DEEPLINE_API_KEY: 'placeholder' };
  // With the saved play named, that name is what runs.
  assert.equal(await deepline.playRef('company-people.play.ts', { ...hosted, COMPANY_PEOPLE_PLAY: ' acme/company-people ' }), 'acme/company-people');
  // Without one, nothing is uploaded: the lookup is refused, naming the setting to fill in.
  for (const [file, setting] of Object.entries(deepline.PLAY_OVERRIDES))
    await assert.rejects(deepline.playRef(file, hosted), (error) => error.code === 'not_configured' && error.message.includes('does not upload play code. Set ' + setting), file);
  assert.deepEqual(deepline.playStatus({ ...hosted, PROFILE_PHOTO_PLAY: 'acme/person-photo' }), {
    savedOnly: true,
    plays: { PROFILE_PHOTO_PLAY: 'acme/person-photo', COMPANY_PHOTOS_PLAY: 'not set', COMPANY_PEOPLE_PLAY: 'not set', COMPANY_PROFILE_PLAY: 'not set' },
    missing: ['COMPANY_PHOTOS_PLAY', 'COMPANY_PEOPLE_PLAY', 'COMPANY_PROFILE_PLAY'],
  });
  // A local machine, whose signed-in CLI may upload, still runs the file kept in the repository.
  assert.match(await deepline.playRef('company-people.play.ts', {}), /plays\/company-people\.play\.ts$/);
  assert.deepEqual([deepline.playStatus({}).savedOnly, deepline.playStatus({}).missing], [false, []]);

  // On the account page, a people list with no saved play reads as not set up, and no one is invented.
  process.env.VERCEL = '1';
  process.env.ACCOUNT_STORE = 'files';
  try {
    await admit('unnamed.example');
    await research.loadOrgChart('unnamed.example');
    const chart = (await store.readAccount('unnamed.example')).orgChart;
    assert.deepEqual([chart.status, chart.rows.length], ['unavailable', 0]);
    assert.match(chart.detail, /runs saved Deepline plays only and does not upload play code\. Set COMPANY_PEOPLE_PLAY/);
    // Named, the saved play is what the CLI is asked to run, and the people arrive.
    process.env.COMPANY_PEOPLE_PLAY = 'company-people.play.ts';
    await research.settleRun('unnamed.example', 'completed');
    await admit('unnamed.example');
    await research.loadOrgChart('unnamed.example');
    assert.equal((await store.readAccount('unnamed.example')).orgChart.rows.length, 7);
    await research.settleRun('unnamed.example', 'completed');
  } finally {
    for (const name of ['VERCEL', 'ACCOUNT_STORE', 'COMPANY_PEOPLE_PLAY']) delete process.env[name];
  }
});

test('a failed play reports what Deepline said, not a pointer to its error stream', async () => {
  const { diagnose } = deepline;
  // The case seen live: the receipt only points elsewhere, and the reason is on the error stream.
  assert.equal(
    diagnose({ receipt: { status: 'failed', error: { message: 'Play run failed. See stderr.' } }, stderr: 'for agents: use the skill\nVersion: 0.4.42\nError: deepline.tools.execute id must be a static string.\n    at check (file:///x/index.mjs:1:1)\n', code: 1 }),
    'Play run failed · Error: deepline.tools.execute id must be a static string',
  );
  // A receipt that is only a pointer adds nothing, and the stream speaks for itself.
  assert.equal(diagnose({ receipt: { error: 'See stderr' }, stderr: 'Insufficient credits: the provider is paused for 15 minutes.\n', code: 1 }), 'Insufficient credits: the provider is paused for 15 minutes');
  // A structured error keeps its code and its details.
  assert.equal(diagnose({ receipt: { error: { message: 'This key cannot upload play code.', code: 'forbidden', details: 'Scope: plays:run' } }, code: 1 }), 'This key cannot upload play code [forbidden] · Scope: plays:run');
  // JSON the CLI printed instead of writing a receipt.
  assert.equal(diagnose({ receipt: null, stdout: JSON.stringify({ error: { message: 'Play acme/company-people not found' } }), code: 1 }), 'Play acme/company-people not found');
  // A run stopped for taking too long says so.
  assert.equal(diagnose({ receipt: null, stderr: '', code: null, timedOut: true, timeoutSeconds: 260 }), 'no answer within 260 seconds, so the run was stopped');
  // With nothing said at all, what is known is still stated.
  assert.equal(diagnose({ receipt: { status: 'failed' }, stderr: '', code: 1 }), 'the run ended as “failed”');
  assert.equal(diagnose({ receipt: null, stderr: '', code: 3 }), 'the CLI exited with code 3 and said nothing more');

  // A credential never reaches the page, whether it is this server's own key or only shaped like one.
  const own = ['dl', 'value', 'for', 'this', 'test'].join('-');
  const shaped = 'abcdefgh'.repeat(2);
  const leaked = diagnose({ receipt: null, stderr: `request failed: 401 Unauthorized for key ${own}\nauthorization: Bearer ${shaped}\n`, code: 1 }, { DEEPLINE_API_KEY: own });
  assert.ok(!leaked.includes(own) && !leaked.includes(shaped), leaked);
  assert.match(leaked, /401 Unauthorized for key \[redacted\]/);

  // Through the runner to the account page: the search and its step record the reason Deepline gave.
  Object.assign(process.env, { DEEPLINE_STUB_FAIL: 'prebuilt/company-to-contact', DEEPLINE_STUB_FAIL_STDERR: 'Error: workspace is over its monthly credit limit.' });
  try {
    await admit('diagnosed.example');
    const outcome = await research.findPeople('diagnosed.example', { question: 'Who evaluates developer tooling?', roles: ['Head of Platform Engineering'] });
    assert.equal(outcome.error, 'company-to-contact did not return a result: Play run failed · Error: workspace is over its monthly credit limit.');
    const account = await store.readAccount('diagnosed.example');
    assert.equal(account.searches.at(-1).error, outcome.error);
    assert.equal(account.run.steps.at(-1).detail, outcome.error);
    await research.settleRun('diagnosed.example', 'failed');
  } finally {
    for (const name of ['DEEPLINE_STUB_FAIL', 'DEEPLINE_STUB_FAIL_STDERR']) delete process.env[name];
  }
});
