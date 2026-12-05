// Checks for the route that reads back which finding leads an account and who is first, and that asks the
// agent to decide it again from the saved record. Run with `npm test`. Nothing here leaves the process:
// the agent is stood in for by a function, and the store is a temporary folder.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const store = mkdtempSync(join(tmpdir(), 'ranking-test-'));
process.env.ACCOUNT_STORE_DIR = store;
for (const name of ['GTM_HOSTED_SNAPSHOT', 'ACCOUNT_STORE', 'VERCEL', 'NEXT_PUBLIC_LOGO_CLIENT_ID']) delete process.env[name];
const ranking = await import('./ranking.ts');

// A saved account, as far as this route reads one: it has to exist, and nothing of it is read here.
const record = (domain: string): any => ({
  schema: 1,
  domain,
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:05:00.000Z',
  identity: { status: 'resolved', source: 'Deepline company-to-info', name: 'Northwind Robotics' },
  run: { id: 'run-2', kind: 'refresh', status: 'completed', mode: 'agent', model: 'a model', startedAt: '2026-12-07T10:00:00.000Z', updatedAt: '2026-12-07T10:05:00.000Z', finishedAt: '2026-12-07T10:05:00.000Z', steps: [] },
  history: [],
  people: {},
  searches: [],
  orgChart: { status: 'not_run', source: 'Org chart', rows: [], reportingLines: [] },
  coverage: [],
  gaps: [],
});
const put = (dir: string, domain: string) => writeFileSync(join(dir, domain + '.json'), JSON.stringify(record(domain)));
const page = { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' };
// The agent, stood in for: it keeps what it was asked and answers as told.
const agent = (answer: { status: number; body: any } | null) => {
  const calls: { path: string; init: any }[] = [];
  return { calls, ask: (async (path: string, init: any) => (calls.push({ path, init }), answer)) as any };
};
const get = (domain: string, ask: any) => ranking.readRanking(new Request(`https://gtm.example/accounts/${domain}/ranking`), domain, { ask });
const post = (domain: string, ask: any, headers: Record<string, string> = page) => ranking.startReevaluation(new Request(`https://gtm.example/accounts/${domain}/ranking`, { method: 'POST', headers }), domain, { ask });
const read = async (response: Response | Promise<Response>) => {
  const answered = await response;
  return [answered.status, await answered.json()] as [number, any];
};

test('the readback is the agent’s own reading of the saved record, for an account that is saved', async () => {
  put(store, 'northwind.example');
  const held = { ok: true, domain: 'northwind.example', lead: { finding: 'java-8', namedBy: 'recommendation' }, firstContact: { person: 'mae', from: 'recommendation' }, surfaces: { slack: ['Northwind Robotics · Researched'] } };
  const answers = agent({ status: 200, body: held });
  assert.deepEqual(await read(get('northwind.example', answers.ask)), [200, held]);
  // One read of the agent's route, naming the account and nothing else.
  assert.deepEqual(answers.calls.map((call) => [call.path, call.init.method]), [['/eve/v1/research?domain=northwind.example', undefined]]);
  // An address that names no saved account is answered here, and the agent is not asked.
  const never = agent({ status: 200, body: held });
  assert.deepEqual([(await read(get('nobody.example', never.ask)))[0], (await read(get('%E0%A4%A', never.ask)))[0], never.calls.length], [404, 404, 0]);
  // What the agent refuses for a reason is passed on with its status. Anything else is a failure to read.
  assert.deepEqual(await read(get('northwind.example', agent({ status: 404, body: { ok: false, error: 'No account is saved for northwind.example.' } }).ask)), [404, { error: 'No account is saved for northwind.example.' }]);
  assert.equal((await read(get('northwind.example', agent({ status: 500, body: null }).ask)))[0], 502);
  assert.equal((await read(get('northwind.example', agent(null).ask)))[0], 502);
});

test('a re-evaluation is asked for by a page of this app, names the account and nothing else, and says how the agent answered', async () => {
  put(store, 'northwind.example');
  // Opened: the agent answers at once, and the result is read back later.
  const opens = agent({ status: 202, body: { ok: true, domain: 'northwind.example', reevaluation: 'reevaluation-1', started: true, sessionId: 'session-1' } });
  assert.deepEqual(await read(post('northwind.example', opens.ask)), [202, { ok: true, reevaluation: 'reevaluation-1', started: true }]);
  // The request to the agent carries the account and the one word that asks for a re-evaluation. No
  // person, no finding and no direction can be sent with it.
  assert.deepEqual(opens.calls.map((call) => [call.path, call.init.method, call.init.body]), [['/eve/v1/research', 'POST', { domain: 'northwind.example', reevaluate: true }]]);
  // One already open is joined, and nothing new is started.
  assert.deepEqual(await read(post('northwind.example', agent({ status: 200, body: { ok: true, domain: 'northwind.example', reevaluation: 'reevaluation-1', started: false } }).ask)), [200, { ok: true, reevaluation: 'reevaluation-1', started: false }]);
  // The agent's own refusals are passed on in its words: research is open, or the server has no model.
  const busy = 'Research is open for northwind.example, and it records the recommended outreach itself when it finishes.';
  assert.deepEqual(await read(post('northwind.example', agent({ status: 409, body: { ok: false, error: busy } }).ask)), [409, { error: busy }]);
  assert.equal((await read(post('northwind.example', agent({ status: 503, body: { ok: false, error: 'It needs a model.' } }).ask)))[0], 503);
  assert.equal((await read(post('northwind.example', agent(null).ask)))[0], 502);

  // A page on another site cannot ask, and an address that names no saved account starts nothing. The
  // agent is not reached for either.
  const never = agent({ status: 202, body: { ok: true, reevaluation: 'reevaluation-9', started: true } });
  assert.equal((await read(post('northwind.example', never.ask, { ...page, 'sec-fetch-site': 'cross-site' })))[0], 403);
  assert.equal((await read(post('northwind.example', never.ask, { ...page, 'sec-fetch-site': 'same-site' })))[0], 403);
  assert.equal((await read(post('northwind.example', never.ask, { 'content-type': 'application/json', origin: 'https://elsewhere.example' })))[0], 403);
  assert.equal((await read(post('nobody.example', never.ask)))[0], 404);
  assert.equal(never.calls.length, 0);
});

test('a read-only copy has no agent, so nothing is read back or re-evaluated there', async () => {
  // The snapshot sits in hosted-accounts under the app's working directory, in the store's own layout.
  const app = mkdtempSync(join(tmpdir(), 'ranking-hosted-'));
  const snapshot = join(app, 'hosted-accounts');
  mkdirSync(snapshot, { recursive: true });
  put(snapshot, 'northwind.example');
  const cwd = process.cwd();
  process.env.GTM_HOSTED_SNAPSHOT = '1';
  process.chdir(app);
  try {
    const never = agent({ status: 202, body: { ok: true, reevaluation: 'reevaluation-9', started: true } });
    assert.deepEqual(await read(get('northwind.example', never.ask)), [409, { error: ranking.READ_ONLY }]);
    assert.deepEqual(await read(post('northwind.example', never.ask)), [409, { error: ranking.READ_ONLY }]);
    assert.equal(never.calls.length, 0);
  } finally {
    process.chdir(cwd);
    delete process.env.GTM_HOSTED_SNAPSHOT;
  }
});
