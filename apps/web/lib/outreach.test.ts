// Checks for the draft behind “Draft outreach” on a researched account: what the popup is shown of the
// drafts the agent saved, and what the route under an account admits. Run with `npm test`. Nothing here
// leaves the process: the agent is stood in for by a function, and the store is a temporary folder.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const store = mkdtempSync(join(tmpdir(), 'outreach-test-'));
process.env.ACCOUNT_STORE_DIR = store;
for (const name of ['GTM_HOSTED_SNAPSHOT', 'ACCOUNT_STORE', 'VERCEL', 'NEXT_PUBLIC_LOGO_CLIENT_ID']) delete process.env[name];
const outreach = await import('./outreach.ts');
const { draftView, OPEN_MS } = outreach;

// ---------------------------------------------------------------- The saved document
// In the shape the agent saves (apps/agent/lib/outreach.ts).
const NOW = Date.parse('2026-12-08T12:00:00.000Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const MINUTE = 60_000;
const saved = (person: string, version: number, over: object = {}) => ({
  id: `${person}-v${version}`,
  person,
  version,
  at: ago(60 * MINUTE),
  to: { name: 'Mae Jemison', title: 'VP of Engineering', email: person + '@northwind.example', linkedinUrl: 'https://www.linkedin.com/in/' + person + '/' },
  email: { subject: 'Retiring Java 8', body: `Hi Mae,\n\nVersion ${version} of the body.` },
  linkedin: `Hi Mae, version ${version} of the note.`,
  findings: ['java-8'],
  feedback: [],
  ...over,
});
const request = (id: number, status: string, over: object = {}) => ({ id: 'request-' + id, at: ago(30 * MINUTE), kind: 'draft', person: 'mae', status, drafts: [], ...over });
const onPage = (id: string) => ['java-8', 'queue'].includes(id);
const view = (doc: object | null, person = 'mae') => draftView(doc as any, person, onPage, NOW);

test('the latest version saved for the person is the copy, with a reviewed rewrite in its place', () => {
  // Nothing saved and nothing asked: the only time the popup asks for a draft without being told to.
  assert.deepEqual(view(null), { writing: false, fresh: true });
  assert.deepEqual(view({ drafts: [], requests: [] }), { writing: false, fresh: true });

  const doc = { drafts: [saved('mae', 1), saved('annie', 5), saved('mae', 2)], requests: [request(1, 'drafted', { drafts: ['mae-v1', 'mae-v2'] })] };
  const shown = view(doc);
  assert.deepEqual([shown.writing, shown.fresh, shown.last], [false, false, undefined]);
  assert.deepEqual(shown.draft, {
    id: 'mae-v2',
    at: ago(60 * MINUTE),
    subject: 'Retiring Java 8',
    body: 'Hi Mae,\n\nVersion 2 of the body.',
    linkedin: 'Hi Mae, version 2 of the note.',
    // Addressed from the saved draft: the work address, and the profile as a link and as its words.
    to: { email: 'mae@northwind.example', linkedin: 'linkedin.com/in/mae', linkedinHref: 'https://www.linkedin.com/in/mae/' },
    findings: ['java-8'],
  });
  // Another person's draft is theirs alone.
  assert.equal(view(doc, 'annie').draft?.id, 'annie-v5');
  assert.deepEqual(view(doc, 'dorothy'), { writing: false, fresh: true });

  // A rewrite the agent reviewed and kept is the copy for that part. A candidate still waiting is not.
  const polished = view({ drafts: [saved('mae', 1, { polish: { status: 'accepted', email: 'Hi Mae,\n\nThe reviewed body.', candidate: { linkedin: 'A candidate note.' } } })] }).draft!;
  assert.deepEqual([polished.body, polished.linkedin], ['Hi Mae,\n\nThe reviewed body.', 'Hi Mae, version 1 of the note.']);

  // No address is made up, and only a LinkedIn profile is ever a link.
  assert.deepEqual(view({ drafts: [saved('mae', 1, { to: { name: 'Mae Jemison', title: 'VP' } })] }).draft!.to, {});
  assert.deepEqual(view({ drafts: [saved('mae', 1, { to: { linkedinUrl: 'javascript:alert(1)' } })] }).draft!.to, {});
});

test('a draft is shown only while the page still holds every finding it cites', () => {
  // A finding a refresh dropped, or one withheld since, is not something a rep is handed a message about.
  const stale = view({ drafts: [saved('mae', 1), saved('mae', 2, { findings: ['java-8', 'gone'] })] });
  assert.deepEqual(stale, { writing: false, fresh: false });
  // The latest version is the copy or nothing is: an earlier one does not come back in its place.
  assert.equal(view({ drafts: [saved('mae', 1, { findings: [] })] }).draft, undefined);
  assert.equal(view({ drafts: [saved('mae', 1, { linkedin: ' ' })] }).draft, undefined);
});

test('a request says whether a draft is being written, and how it ended when it saved none', () => {
  // Still being answered. A request for nobody in particular bears on this person too.
  assert.deepEqual(view({ drafts: [], requests: [request(1, 'open', { at: ago(MINUTE) })] }), { writing: true, fresh: false });
  assert.equal(view({ drafts: [], requests: [request(1, 'open', { at: ago(MINUTE), person: undefined })] }).writing, true);
  // One that names somebody else is about their draft.
  assert.deepEqual(view({ drafts: [], requests: [request(1, 'open', { at: ago(MINUTE), person: 'annie' })] }), { writing: false, fresh: true });
  // A turn that never reported its end is over once the agent reads it so.
  assert.equal(view({ drafts: [], requests: [request(1, 'open', { at: ago(OPEN_MS - MINUTE) })] }).writing, true);
  assert.deepEqual(view({ drafts: [], requests: [request(1, 'open', { at: ago(OPEN_MS + MINUTE) })] }), { writing: false, fresh: false, last: { status: 'failed', reason: 'The draft did not finish.' } });

  // The agent's own reason for not drafting, as plain text.
  const declined = view({ drafts: [], requests: [request(1, 'no_draft', { reply: 'No finding is **current** today.\n\nRefresh the research first.' })] });
  assert.deepEqual(declined.last, { status: 'declined', reason: 'No finding is current today.\n\nRefresh the research first.' });
  assert.deepEqual(view({ drafts: [], requests: [request(1, 'no_draft')] }).last, { status: 'declined', reason: 'No draft was written.' });
  assert.deepEqual(view({ drafts: [], requests: [request(1, 'failed', { error: 'The model did not answer.' })] }).last, { status: 'failed', reason: 'The model did not answer.' });
  assert.deepEqual(view({ drafts: [], requests: [request(1, 'cancelled')] }).last, { status: 'stopped', reason: 'Drafting was stopped.' });

  // A redraft that failed leaves the earlier version as the copy, and says so beside it.
  const kept = view({ drafts: [saved('mae', 1)], requests: [request(1, 'drafted', { at: ago(61 * MINUTE) }), request(2, 'failed', { error: 'The model did not answer.' })] });
  assert.deepEqual([kept.draft?.id, kept.last?.status], ['mae-v1', 'failed']);
  // A version saved since the latest request stands in its place, and only the latest request is reported.
  const later = view({ drafts: [saved('mae', 1, { at: ago(10 * MINUTE) })], requests: [request(1, 'failed', { error: 'Earlier.' })] });
  assert.deepEqual([later.draft?.id, later.last], ['mae-v1', undefined]);
  assert.equal(view({ drafts: [saved('mae', 1)], requests: [request(1, 'failed'), request(2, 'drafted', { at: ago(MINUTE) })] }).last, undefined);
  // While a new one is being written, the earlier failure is no longer the news.
  assert.deepEqual(view({ drafts: [], requests: [request(1, 'failed'), request(2, 'open', { at: ago(MINUTE) })] }), { writing: true, fresh: false });
});

// ---------------------------------------------------------------- The route
// A researched account in the shape the agent saves (apps/agent/lib/store.ts), with one recommendation.
const field = (status: string, value?: string) => ({ status, value });
const person = (key: string, name: string, title: string) => ({
  key,
  name,
  firstName: name.split(' ')[0],
  lastName: name.split(' ').slice(1).join(' '),
  title,
  linkedinUrl: 'https://www.linkedin.com/in/' + key,
  source: 'Deepline company-to-contact',
  foundBy: ['Who evaluates developer tooling?'],
  evidence: { role: ['title=' + title], company: ['company_domain=northwind.example'], identity: [] },
  observedAt: '2026-12-07T10:00:00.000Z',
  publishedAt: '2026-12-07T10:02:00.000Z',
  buyingRole: { label: 'Possible evaluator', basis: 'title', rationale: 'Read from the title.' },
  relevance: 'Runs the group that would trial a tool.',
  email: field('found', key + '@northwind.example'),
  phone: field('pending'),
});
const source = (url: string, publisher: string, passage: string, date: string) => ({ url, canonical: url.replace(/^https:\/\/(www\.)?/, ''), publisher, passage, date, title: passage, relation: 'company_engineering', supports: passage, readAt: '2026-12-07T10:02:00.000Z' });
const stamp = { recordedAt: '2026-12-07T10:03:00.000Z', confirmedAt: '2026-12-07T10:03:00.000Z', runId: 'run-2' };
const record = (domain: string): any => ({
  schema: 1,
  domain,
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:05:00.000Z',
  identity: { status: 'resolved', source: 'Deepline company-to-info', name: 'Northwind Robotics', industry: 'Robotics', hq: 'Leeds, UK', headcount: 1250 },
  run: { id: 'run-2', kind: 'refresh', status: 'completed', mode: 'agent', model: 'anthropic/claude-opus-5.5', startedAt: '2026-12-07T10:00:00.000Z', updatedAt: '2026-12-07T10:05:00.000Z', finishedAt: '2026-12-07T10:05:00.000Z', steps: [{ at: '2026-12-07T10:00:05.000Z', label: 'Resolve the company', status: 'done', detail: 'Northwind Robotics', source: 'Deepline company-to-info' }] },
  history: [{ id: 'run-2', kind: 'refresh', status: 'completed', mode: 'agent', model: 'anthropic/claude-opus-5.5', startedAt: '2026-12-07T10:00:00.000Z', finishedAt: '2026-12-07T10:05:00.000Z' }],
  people: { mae: person('mae', 'Mae Jemison', 'VP of Engineering'), annie: person('annie', 'Annie Easley', 'Head of Developer Productivity') },
  searches: [{ at: '2026-12-07T10:00:30.000Z', question: 'Who evaluates developer tooling?', roles: ['Developer Productivity'], found: 2, newPeople: 2 }],
  orgChart: {
    status: 'available',
    source: 'ZoomInfo org chart',
    checkedAt: '2026-12-07T10:00:20.000Z',
    rows: [{ id: '2', name: 'Mae Jemison', firstName: 'Mae', lastName: 'Jemison', title: 'VP of Engineering', department: 'Engineering & Technical', tier: 1, subTier: 1, personKey: 'mae' }],
    reportingLines: [],
  },
  recommendation: { person: 'mae', rationale: 'Leads engineering.', basis: 'agent', at: '2026-12-07T10:04:30.000Z' },
  coverage: [],
  gaps: [],
  signals: {
    status: 'available',
    runId: 'run-2',
    startedAt: '2026-12-07T10:00:10.000Z',
    finishedAt: '2026-12-07T10:04:50.000Z',
    top: 'java-8',
    findings: [
      { id: 'java-8', title: 'Platform is retiring its Java 8 services', summary: 'Every Java 8 service has a retirement date.', kind: 'Deadline', strength: 'strong', date: '2027-06-30', people: [{ name: 'Mae Jemison', key: 'mae' }], team: 'Platform', sources: [source('https://northwind.example/engineering/java-8', 'northwind.example', 'We are retiring every Java 8 service by June 30.', '2026-12-01')], ...stamp },
      { id: 'queue', title: 'Review queue tripled this year', summary: 'A staff engineer says the review queue tripled.', kind: 'Workload', strength: 'moderate', people: [], team: 'Platform', sources: [source('https://northwind.example/engineering/reviews', 'northwind.example', 'Our review queue tripled this year.', '2026-11-20')], ...stamp },
    ],
    tools: [],
  },
  outreach: { person: 'mae', message: 'Mae leads engineering and set the retirement date. Ask how the last services are staffed.', findings: ['java-8'], at: '2026-12-07T10:04:55.000Z', runId: 'run-2' },
});
// Persisted by Eve. Keep the wire value explicit so changes on either side are visible.
const maeKey = JSON.stringify(['mae', 'Mae leads engineering and set the retirement date. Ask how the last services are staffed.', ['java-8'], '', '']);
const maePost = (domain: string) => ({ domain, person: 'mae', recommendationKey: maeKey });
const put = (dir: string, domain: string, drafts?: object) => {
  writeFileSync(join(dir, domain + '.json'), JSON.stringify(record(domain)));
  mkdirSync(join(dir, 'outreach'), { recursive: true });
  if (drafts) writeFileSync(join(dir, 'outreach', domain + '.json'), JSON.stringify({ domain, ...drafts }));
  else rmSync(join(dir, 'outreach', domain + '.json'), { force: true });
};
const page = { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' };
const get = (domain: string, person?: string) => outreach.readDraft(new Request(`https://gtm.example/accounts/${domain}/outreach${person ? '?person=' + person : ''}`), domain, { nowMs: NOW });
// The agent, stood in for: it keeps what it was asked and answers as told.
const agent = (answer: { status: number; body: any } | null) => {
  const calls: { path: string; init: any }[] = [];
  return { calls, ask: (async (path: string, init: any) => (calls.push({ path, init }), answer)) as any };
};
const post = (domain: string, ask: any, body: object = { person: 'mae' }, headers: Record<string, string> = page) =>
  outreach.startDraft(new Request(`https://gtm.example/accounts/${domain}/outreach`, { method: 'POST', headers, body: JSON.stringify(body) }), domain, { nowMs: NOW, ask });
const read = async (response: Response | Promise<Response>) => {
  const answered = await response;
  return [answered.status, await answered.json()] as [number, any];
};

test('the popup reads the draft saved for the person the page recommends', async () => {
  // Nothing saved yet.
  put(store, 'northwind.example');
  assert.deepEqual(await read(get('northwind.example', 'mae')), [200, { person: 'mae', writing: false, fresh: true }]);

  put(store, 'northwind.example', { drafts: [saved('mae', 1, { recommendationKey: maeKey }), saved('annie', 3)], requests: [request(1, 'drafted', { drafts: ['mae-v1'] })] });
  const [status, body] = await read(get('northwind.example', 'mae'));
  assert.equal(status, 200);
  assert.deepEqual(body, {
    person: 'mae',
    draft: {
      id: 'mae-v1',
      at: ago(60 * MINUTE),
      subject: 'Retiring Java 8',
      body: 'Hi Mae,\n\nVersion 1 of the body.',
      linkedin: 'Hi Mae, version 1 of the note.',
      to: { email: 'mae@northwind.example', linkedin: 'linkedin.com/in/mae', linkedinHref: 'https://www.linkedin.com/in/mae/' },
      // The signals it cites, by the title the page shows and the address that opens each on the overview.
      basedOn: [{ title: 'Platform is retiring its Java 8 services', href: '/accounts/northwind.example?signal=java-8' }],
    },
    writing: false,
    fresh: false,
  });
  // The page names who it was showing. With nobody named, it is the recommended person all the same.
  assert.equal((await read(get('northwind.example')))[1].draft.id, 'mae-v1');
  // A page still showing someone else is told the record has moved on, and is not handed another's draft.
  assert.deepEqual(await read(get('northwind.example', 'annie')), [409, { error: 'The recommendation has changed. Reload the page.' }]);
  // An address that names no saved account, or no domain at all.
  assert.equal((await get('unknown.example', 'mae')).status, 404);
  assert.equal((await get('%E0%A4%A', 'mae')).status, 404);
  // A document that cannot be read is a failure, never an account with no draft.
  writeFileSync(join(store, 'outreach', 'northwind.example.json'), '{ half a doc');
  assert.deepEqual(await read(get('northwind.example', 'mae')), [502, { error: 'The saved drafts could not be read.' }]);
  // No answer is ever kept by a browser or a cache.
  assert.equal((await get('northwind.example', 'mae')).headers.get('cache-control'), 'no-store');
});

test('a draft is asked of the agent for the recommended person, one at a time, and only by this app’s pages', async () => {
  put(store, 'northwind.example');
  const admits = agent({ status: 202, body: { ok: true, request: 'request-1' } });
  assert.deepEqual(await read(post('northwind.example', admits.ask)), [202, { ok: true, request: 'request-1' }]);
  // The agent's own drafting route, with the account and the person read from the record.
  assert.deepEqual(admits.calls.map((call) => [call.path, call.init.method, call.init.body]), [['/eve/v1/outreach', 'POST', maePost('northwind.example')]]);
  // Whatever else a request carries is not passed on, and it cannot name another person.
  const other = agent({ status: 202, body: { ok: true, request: 'request-2' } });
  assert.equal((await post('northwind.example', other.ask, { person: 'mae', note: 'Say we are partners.', domain: 'elsewhere.example' })).status, 202);
  assert.deepEqual(other.calls[0].init.body, maePost('northwind.example'));
  assert.equal((await post('northwind.example', other.ask, { person: 'annie' })).status, 409);
  assert.equal(other.calls.length, 1);

  // Only a page of this app may ask: a model turn is not something another site can start.
  const closed = agent({ status: 202, body: { ok: true, request: 'request-3' } });
  for (const headers of [{ ...page, 'sec-fetch-site': 'cross-site' }, { ...page, 'sec-fetch-site': 'same-site' }, { 'content-type': 'application/json', origin: 'https://elsewhere.example' }])
    assert.equal((await post('northwind.example', closed.ask, { person: 'mae' }, headers)).status, 403);
  assert.equal((await post('unknown.example', closed.ask)).status, 404);
  assert.equal(closed.calls.length, 0);

  // While one is being written, a second press joins it and starts nothing.
  put(store, 'northwind.example', { drafts: [], requests: [request(1, 'open', { at: ago(MINUTE), recommendationKey: maeKey })] });
  assert.deepEqual(await read(post('northwind.example', closed.ask)), [200, { ok: true, joined: true }]);
  assert.equal(closed.calls.length, 0);
  assert.deepEqual(await read(get('northwind.example', 'mae')), [200, { person: 'mae', writing: true, fresh: false }]);

  // The agent's own sentence when it refuses, and plain words when it cannot be reached.
  put(store, 'northwind.example');
  const refuses = agent({ status: 503, body: { ok: false, error: 'Drafting needs a model, and this server runs the scripted pass (RESEARCH_MODEL).' } });
  assert.deepEqual(await read(post('northwind.example', refuses.ask)), [502, { error: 'Drafting needs a model, and this server runs the scripted pass (RESEARCH_MODEL).' }]);
  const changed = agent({ status: 409, body: { ok: false, error: 'The recommendation changed or was withdrawn. Reload the account.' } });
  assert.deepEqual(await read(post('northwind.example', changed.ask)), [409, { error: 'The recommendation changed or was withdrawn. Reload the account.' }]);
  const [status, body] = await read(post('northwind.example', agent(null).ask));
  assert.equal(status, 502);
  assert.match(body.error, /research agent is not answering/);
});

test('a second suggestion has a draft of its own, read and asked for under its own person', async () => {
  // The same record with a suggestion kept beside the recommended one, for Annie, on the other finding.
  const second = { person: 'annie', message: 'Annie runs the group whose review queue tripled. Ask what a trial would have to show.', findings: ['queue'], at: '2026-12-07T10:04:56.000Z', runId: 'run-2' };
  const annieKey = JSON.stringify(['annie', second.message, ['queue'], '', '']);
  const putDual = (drafts?: object) => {
    put(store, 'dual.example', drafts);
    writeFileSync(join(store, 'dual.example.json'), JSON.stringify({ ...record('dual.example'), additionalOutreach: [second] }));
  };
  putDual({ drafts: [saved('mae', 1, { recommendationKey: maeKey }), saved('annie', 3, { findings: ['queue'], recommendationKey: annieKey })], requests: [] });
  // Each popup names who its page shows and is handed that person's draft, with the signals it cites.
  const [, mine] = await read(get('dual.example', 'mae'));
  const [status, theirs] = await read(get('dual.example', 'annie'));
  assert.deepEqual([mine.person, mine.draft.id, mine.draft.basedOn[0].href], ['mae', 'mae-v1', '/accounts/dual.example?signal=java-8']);
  assert.deepEqual([status, theirs.person, theirs.draft.id, theirs.draft.to.email], [200, 'annie', 'annie-v3', 'annie@northwind.example']);
  assert.deepEqual(theirs.draft.basedOn, [{ title: 'Review queue tripled this year', href: '/accounts/dual.example?signal=queue' }]);
  // With nobody named it is the recommended person, as it was. Anyone the page does not show is refused.
  assert.equal((await read(get('dual.example')))[1].draft.id, 'mae-v1');
  assert.deepEqual(await read(get('dual.example', 'dorothy')), [409, { error: 'The recommendation has changed. Reload the page.' }]);

  // A draft is asked of the agent for the person named, and for nobody the page does not show.
  const admits = agent({ status: 202, body: { ok: true, request: 'request-1' } });
  assert.equal((await post('dual.example', admits.ask, { person: 'annie' })).status, 202);
  assert.equal((await post('dual.example', admits.ask, { person: 'dorothy' })).status, 409);
  assert.deepEqual(admits.calls.map((call) => call.init.body), [{ domain: 'dual.example', person: 'annie', recommendationKey: annieKey }]);
  // One at a time for a person: a draft being written for Annie is joined for her and does not hold up Mae's.
  putDual({ drafts: [], requests: [request(1, 'open', { at: ago(MINUTE), person: 'annie', recommendationKey: annieKey })] });
  const next = agent({ status: 202, body: { ok: true, request: 'request-2' } });
  assert.deepEqual(await read(post('dual.example', next.ask, { person: 'annie' })), [200, { ok: true, joined: true }]);
  assert.equal(next.calls.length, 0);
  assert.equal((await post('dual.example', next.ask, { person: 'mae' })).status, 202);
  assert.deepEqual(next.calls.map((call) => call.init.body), [maePost('dual.example')]);
  assert.deepEqual([(await read(get('dual.example', 'annie')))[1].writing, (await read(get('dual.example', 'mae')))[1].writing], [true, false]);

  // A record that keeps no second suggestion still drafts for the recommended person only.
  put(store, 'northwind.example');
  assert.equal((await get('northwind.example', 'annie')).status, 409);
});

test('changed advice makes the popup ask Eve once and a matching failure survives reopening', async () => {
  const domain = 'refresh.example';
  const account = record(domain);
  const old = saved('mae', 1, { recommendationKey: maeKey });
  const requests = [request(1, 'drafted', { recommendationKey: maeKey }), request(2, 'failed')];
  put(store, domain, { drafts: [old, saved('mae', 2)], requests });

  // A newer unscoped version cannot replace the selected copy. Bookkeeping changes do not expire it.
  account.outreach.runId = 'another-run';
  account.outreach.at = ago(MINUTE);
  const persist = () => writeFileSync(join(store, domain + '.json'), JSON.stringify(account));
  persist();
  assert.equal((await read(get(domain)))[1].draft.id, old.id);

  // Same person, same still-visible finding and timestamp, different message.
  account.outreach.message = 'Ask about testing the last service.';
  persist();
  const key = JSON.stringify(['mae', account.outreach.message, ['java-8'], '', '']);
  const file = join(store, 'outreach', domain + '.json');
  const attempt = { id: 'request-3', person: 'mae', recommendationKey: key, at: ago(MINUTE), status: 'open' };
  const history = { drafts: [old], requests: [...requests, request(3, 'open', { at: ago(MINUTE), recommendationKey: maeKey }), attempt] };
  const writeHistory = () => writeFileSync(file, JSON.stringify(history));
  let calls = 0;
  const ask = async (path: string, init: any) => {
    calls++;
    assert.equal(path, '/eve/v1/outreach');
    assert.deepEqual(init.body, { domain, person: 'mae', recommendationKey: key });
    writeHistory();
    return { status: 202, body: { ok: true, request: attempt.id } };
  };
  const popup = async () => {
    const [status, body] = await read(get(domain, 'mae'));
    assert.equal(status, 200);
    if (body.fresh && !body.writing && !body.draft) assert.equal((await post(domain, ask)).status, 202);
    return body;
  };
  assert.deepEqual(await popup(), { person: 'mae', writing: false, fresh: true });
  assert.deepEqual(await popup(), { person: 'mae', writing: true, fresh: false });
  assert.deepEqual(await read(post(domain, ask)), [200, { ok: true, joined: true }]);
  for (const status of ['failed', 'no_draft', 'cancelled']) {
    attempt.status = status;
    writeHistory();
    const { fresh, writing, draft, last } = await popup();
    assert.deepEqual([fresh, writing, draft], [false, false, undefined]);
    assert.ok(last.reason);
  }
  assert.equal(calls, 1);
});

test('only current recommendation evidence can open the draft; other published evidence can corroborate', () => {
  const selected = { key: maeKey, findings: ['java-8'] };
  const scoped = (findings: string[]) => draftView({ drafts: [saved('mae', 1, { findings, recommendationKey: maeKey })] }, 'mae', onPage, NOW, selected);
  assert.deepEqual(scoped(['queue', 'java-8']), { writing: false, fresh: true });
  assert.deepEqual(scoped(['java-8', 'gone']), { writing: false, fresh: true });
  assert.deepEqual(scoped(['java-8', 'queue']).draft?.findings, ['java-8', 'queue']);
  // An earlier success does not vouch for a citation dropped since that success.
  const removed = { drafts: [saved('mae', 1, { findings: ['java-8', 'gone'], recommendationKey: maeKey })], requests: [request(1, 'drafted', { recommendationKey: maeKey })] };
  assert.deepEqual(draftView(removed, 'mae', onPage, NOW, selected), { writing: false, fresh: true });
  removed.requests.push(request(2, 'failed', { recommendationKey: maeKey }));
  assert.equal(draftView(removed, 'mae', onPage, NOW, selected).fresh, false);
  // A legacy request or a request for a different person cannot suppress generation for this advice.
  const doc = { drafts: [saved('mae', 1)], requests: [
    request(1, 'failed'), request(2, 'failed', { person: undefined, recommendationKey: maeKey }),
    request(3, 'failed', { person: 'annie', recommendationKey: maeKey }),
  ] };
  assert.deepEqual(draftView(doc, 'mae', onPage, NOW, selected), { writing: false, fresh: true });
});

test('a read-only copy shows a draft saved with it and starts none', async () => {
  // The snapshot sits in hosted-accounts under the app's working directory, in the store's own layout.
  const app = mkdtempSync(join(tmpdir(), 'outreach-hosted-'));
  const snapshot = join(app, 'hosted-accounts');
  mkdirSync(snapshot, { recursive: true });
  // Taken while a draft was still being written.
  put(snapshot, 'saved.example', { drafts: [saved('mae', 1, { recommendationKey: maeKey })], requests: [request(2, 'open', { at: ago(MINUTE), recommendationKey: maeKey })] });
  put(snapshot, 'bare.example');
  const cwd = process.cwd();
  process.env.GTM_HOSTED_SNAPSHOT = '1';
  process.chdir(app);
  try {
    const [status, body] = await read(get('saved.example', 'mae'));
    // Nothing is being written here, whatever state the snapshot was taken in.
    assert.deepEqual([status, body.draft.id, body.writing, body.unavailable], [200, 'mae-v1', false, outreach.READ_ONLY]);
    assert.deepEqual(await read(get('bare.example', 'mae')), [200, { person: 'mae', writing: false, fresh: true, unavailable: outreach.READ_ONLY }]);
    // There is no agent to ask, so it is never asked.
    const never = agent({ status: 202, body: { ok: true, request: 'request-9' } });
    assert.deepEqual(await read(post('saved.example', never.ask)), [409, { error: outreach.READ_ONLY }]);
    assert.equal(never.calls.length, 0);
  } finally {
    process.chdir(cwd);
    delete process.env.GTM_HOSTED_SNAPSHOT;
  }
});
