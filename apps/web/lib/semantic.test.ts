// Checks for semantic account search: the order the dialog lists an answer in, what the model is and is not
// given, and what the search route admits. Run with `npm test`. Nothing here leaves the process: SubQ is
// stood in for by a function, so no key is needed and none is read.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

// An empty local store, so an address for a researched account names nothing here.
process.env.ACCOUNT_STORE_DIR = mkdtempSync(join(tmpdir(), 'semantic-test-'));
for (const name of ['GTM_HOSTED_SNAPSHOT', 'ACCOUNT_STORE', 'VERCEL', 'SUBQ_API_KEY']) delete process.env[name];
const { entryId, holdsContact, searchOrder, semanticOrder, semanticQuery, withoutContacts } = await import('./search.ts');
const semantic = await import('./semantic.ts');
const { sample } = await import('./model.ts');
const { caps } = semantic;

// A small account. Omar's row holds a found email and phone, as a researched account's can.
const scopes: [string, string][] = [
  ['signals', 'Signals'],
  ['people', 'People'],
  ['facts', 'Facts'],
];
const order = scopes.map(([key]) => key);
const entries = [
  { scope: 'signals', key: 'freeze', title: 'Hiring freeze lifted', details: ['Platform team reopens six roles'], tag: 'Hiring', meta: '3 Dec', href: '/acme/signals/freeze', source: '/acme/signals/freeze?evidence=blog' },
  { scope: 'signals', key: 'renewal', title: 'Contract renewal due', details: ['The CI vendor contract ends in March'], href: '/acme/signals/renewal' },
  { scope: 'people', key: 'dana', title: 'Dana Whitlock', details: ['Chief Financial Officer', 'Finance'], meta: 'Approver', href: '/acme?person=dana', photo: '/acme/photo/dana' },
  { scope: 'people', key: 'omar', title: 'Omar Reyes', details: ['Head of Platform Engineering', 'omar.reyes@acme.example', '+1 (415) 555-0134'], href: '/acme?person=omar' },
  { scope: 'facts', key: 'Employees', title: 'Employees', details: ['1,250'] },
];
const index = { base: '/acme', name: 'Acme', scopes, entries };
const names = (list: { scope: string; key: string }[]) => list.map(entryId);

// ---------------------------------------------------------------- The dialog's order
test('a semantic answer lists records that share no word with the search, the closest first', () => {
  const asked = 'who signs the budget';
  // Nothing holds the words typed, so the search on text alone finds nothing.
  assert.deepEqual(searchOrder(entries, asked, order), []);
  // The answer names Dana first. Her scope leads, and its rows stay together.
  assert.deepEqual(names(semanticOrder(entries, asked, order, ['people:dana', 'signals:renewal', 'people:omar'])), ['people:dana', 'people:omar', 'signals:renewal']);
  // A name the page does not hold is no row, and an empty answer is the search on text.
  assert.deepEqual(names(semanticOrder(entries, asked, order, ['people:gone', 'ghost:none', 'signals:freeze'])), ['signals:freeze']);
  assert.deepEqual(semanticOrder(entries, 'platform', order, []), searchOrder(entries, 'platform', order));
});

test('rows that hold the text typed never move when the semantic answer arrives', () => {
  const typed = searchOrder(entries, 'platform', order);
  assert.deepEqual(names(typed), ['signals:freeze', 'people:omar']);
  const merged = semanticOrder(entries, 'platform', order, ['people:dana', 'signals:renewal', 'people:omar', 'ghost:none']);
  // The answer adds its rows after the typed ones of each scope. The first row, which Enter opens, is unchanged.
  assert.deepEqual(names(merged), ['signals:freeze', 'signals:renewal', 'people:omar', 'people:dana']);
  assert.deepEqual(merged.filter((entry) => typed.includes(entry)), typed);
  assert.equal(merged[0], typed[0]);
  // A scope the answer alone fills follows every scope with a typed match, the one with the closest row first.
  assert.deepEqual(names(semanticOrder(entries, 'renewal', order, ['facts:Employees', 'people:dana'])), ['signals:renewal', 'facts:Employees', 'people:dana']);
  // With nothing typed the list is the index as built, whatever an answer says.
  assert.deepEqual(semanticOrder(entries, '', order, ['people:dana']), entries);
});

test('only a search worth a call is asked', () => {
  assert.equal(semanticQuery('  who   signs the budget '), 'who signs the budget');
  assert.equal(semanticQuery('CFO'), 'CFO');
  // Too short to mean anything, or no words at all.
  for (const typed of ['', 'ab', 'a b', '123 456']) assert.equal(semanticQuery(typed), '', typed);
  assert.equal(semanticQuery('x'.repeat(161)), '');
  // A private contact is never sent, alone or inside a sentence.
  for (const typed of ['omar.reyes@acme.example', 'who is omar.reyes@acme.example', 'call +1 (415) 555-0134', '020 7946 0958']) assert.equal(semanticQuery(typed), '', typed);
  // A record's exact title is already the first row.
  assert.equal(semanticQuery('dana whitlock', entries), '');
  assert.equal(semanticQuery('Dana', entries), 'Dana');
});

test('emails and phone numbers are taken out of text, and dates and figures are left', () => {
  assert.equal(withoutContacts('Head of Platform Engineering'), 'Head of Platform Engineering');
  assert.equal(withoutContacts('Reach omar.reyes@acme.example or +1 (415) 555-0134 today'), 'Reach or today');
  assert.equal(withoutContacts('omar.reyes@acme.example'), '');
  assert.equal(withoutContacts('(0113) 496 0000'), '');
  for (const kept of ['Founded 2015 · $120M raised · 1,250 employees · 7 Dec 2026', 'Read 2026-12-07', 'Series F, 2019-2024']) {
    assert.equal(withoutContacts(kept), kept);
    assert.equal(holdsContact(kept), false, kept);
  }
  // Taking a contact out never leaves text that reads as one.
  for (const text of ['12345 a@b.example 67890', '0113 a@b.example 496 0000', 'x@y.example@z.example']) assert.equal(holdsContact(withoutContacts(text)), false, text);
});

// ---------------------------------------------------------------- What the model reads
test('the options are the account’s own results in words, with no contact, address or record key', () => {
  const { options, ids } = semantic.candidates(index);
  assert.deepEqual(ids, ['facts:Employees', 'signals:freeze', 'signals:renewal', 'people:dana', 'people:omar']);
  assert.deepEqual(options, {
    r0: 'Facts: Employees · 1,250',
    r1: 'Signals: Hiring freeze lifted · Platform team reopens six roles · Hiring · 3 Dec',
    r2: 'Signals: Contract renewal due · The CI vendor contract ends in March',
    r3: 'People: Dana Whitlock · Chief Financial Officer · Finance · Approver',
    r4: 'People: Omar Reyes · Head of Platform Engineering',
  });
  const sent = JSON.stringify(semantic.decisionBody(index, 'who signs the budget', options));
  assert.doesNotMatch(sent, /@|555|\/acme|photo|evidence/);
  // A result that is nothing but a contact is no option.
  assert.deepEqual(semantic.candidates({ ...index, entries: [{ scope: 'people', key: 'e', title: 'a@b.example', details: [] }] }).ids, []);
});

test('one question holds at most what the endpoint takes, and the largest scope gives way first', () => {
  const facts = ['Website', 'Industry', 'Employees'].map((title) => ({ scope: 'facts', key: title, title, details: ['Value'] }));
  const chart = Array.from({ length: 2600 }, (_, n) => ({ scope: 'org', key: 'p' + n, title: 'Person ' + n, details: ['Engineer'] }));
  const { options, ids } = semantic.candidates({ base: '/big', name: 'Big', scopes: [['org', 'Org chart'], ['facts', 'Facts']], entries: [...chart, ...facts] });
  // 2,500 options with "no record" among them.
  assert.equal(ids.length, semantic.limits.options - 1);
  assert.equal(Object.keys(options).length, ids.length);
  assert.deepEqual(ids.slice(0, 3), ['facts:Website', 'facts:Industry', 'facts:Employees']);
  assert.deepEqual([ids[3], ids.at(-1)], ['org:p0', 'org:p2495']);
  assert.equal(options.r3, 'Org chart: Person 0 · Engineer');
  // No option outgrows its allowance.
  const long = semantic.candidates({ ...index, entries: [{ scope: 'signals', key: 'long', title: 'Long', details: ['word '.repeat(200)] }] });
  assert.equal(long.options.r0.length, semantic.limits.optionChars);
});

test('the question is fixed: SubQ Snap 1.3, one choice, the search as the state', () => {
  const { options } = semantic.candidates(index);
  const body = semantic.decisionBody(index, 'who signs the budget', options);
  assert.deepEqual(Object.keys(body).sort(), ['model', 'questions', 'state']);
  assert.equal(body.model, 'subq-snap-1.3');
  assert.deepEqual(body.state, { account: 'Acme', search: 'who signs the budget' });
  assert.deepEqual(Object.keys(body.questions), ['match']);
  assert.equal(body.questions.match.type, 'choice');
  assert.deepEqual(Object.keys(body.questions.match.criteria), ['r0', 'r1', 'r2', 'r3', 'r4', 'none']);
  assert.equal(semantic.SUBQ_URL, 'https://api.subq.ai/v1/systemone');
});

const answer = (probabilities: Record<string, unknown>) => ({ answers: { match: { type: 'choice', choice: 'r0', probabilities, confidence: 0.7 } } });
test('an answer is read as the options that stand out, the likeliest first', () => {
  const ids = ['a', 'b', 'c', 'd'];
  assert.deepEqual(semantic.readAnswer(answer({ r0: 0.05, r1: 0.6, r2: 0.3, r3: 0, none: 0.05 }), ids), ['b', 'c']);
  // Half the belief on "no record" is no result, and so is none on any record.
  assert.deepEqual(semantic.readAnswer(answer({ r0: 0.5, none: 0.5 }), ids), []);
  assert.deepEqual(semantic.readAnswer(answer({ r0: 0, r1: 0, none: 0.2 }), ids), []);
  // Only options this server named count, and only numbers.
  assert.deepEqual(semantic.readAnswer(answer({ r9: 0.9, constructor: 0.9, r0: 0.1 }), ids), ['a']);
  assert.deepEqual(semantic.readAnswer(answer({ r0: '0.9', r1: 0.4, r2: Number.NaN }), ids), ['b']);
  // An even split between many options says nothing.
  const thirty = Array.from({ length: 30 }, (_, n) => 'id' + n);
  assert.deepEqual(semantic.readAnswer(answer(Object.fromEntries(thirty.map((_, n) => ['r' + n, 1 / 30]))), thirty), []);
  // Among thousands of options the bar follows their number, and a long answer is cut to the dialog's dozen.
  const many = Array.from({ length: 2000 }, (_, n) => 'id' + n);
  const twenty = Object.fromEntries(Array.from({ length: 20 }, (_, n) => ['r' + (100 + n), 0.04]));
  assert.deepEqual(semantic.readAnswer(answer({ ...twenty, none: 0.2 }), many), Array.from({ length: semantic.limits.results }, (_, n) => 'id' + (100 + n)));
  // Anything that is not the documented shape is no answer at all.
  for (const reply of [null, 'ok', {}, { answers: {} }, { answers: { match: {} } }, { answers: { match: { probabilities: [1, 2] } } }]) assert.equal(semantic.readAnswer(reply, ids), null);
});

// ---------------------------------------------------------------- Ceilings
test('calls are counted per caller, per account and in flight, over a sliding minute', () => {
  let now = 0;
  const guard = semantic.createGuard(() => now);
  for (let n = 0; n < caps.perClient; n++) assert.equal(guard.admit('203.0.113.7', '/acme'), 0);
  // The caller's minute is full. The wait runs to when its first call leaves the window, and is not counted.
  assert.equal(guard.admit('203.0.113.7', '/acme'), caps.windowMs);
  assert.equal(guard.admit('203.0.113.8', '/acme'), 0);
  now = caps.windowMs - 1;
  assert.equal(guard.admit('203.0.113.7', '/acme'), 1);
  now = caps.windowMs;
  assert.equal(guard.admit('203.0.113.7', '/acme'), 0);

  // One account has a ceiling of its own, whoever asks.
  now = 0;
  const perAccount = semantic.createGuard(() => now);
  for (let n = 0; n < caps.perAccount; n++) assert.equal(perAccount.admit('caller-' + n, '/acme'), 0);
  assert.equal(perAccount.admit('someone-else', '/acme'), caps.windowMs);
  assert.equal(perAccount.admit('someone-else', '/other'), 0);

  // No more than a few calls wait on the model at once. Leaving twice frees one place, not two.
  const flight = semantic.createGuard(() => now);
  const leaves = Array.from({ length: caps.inFlight }, () => flight.enter());
  assert.equal(flight.admit('a', '/acme'), 1000);
  leaves[0]();
  leaves[0]();
  assert.equal(flight.admit('a', '/acme'), 0);
  flight.enter();
  assert.equal(flight.admit('a', '/acme'), 1000);

  // An answer is kept for a while, then asked for again.
  guard.keep('k', ['people:dana']);
  assert.deepEqual(guard.recall('k'), ['people:dana']);
  now += caps.cacheMs;
  assert.equal(guard.recall('k'), undefined);
});

// ---------------------------------------------------------------- The route
type Call = { url: string; init: any; body: any };
// Stands in for SubQ. It records what it was sent and answers with `reply`.
function subq(reply: unknown, status = 200) {
  const calls: Call[] = [];
  const fetcher = (async (url: any, init: any) => {
    calls.push({ url: String(url), init, body: JSON.parse(init.body) });
    return Response.json(reply, { status });
  }) as typeof fetch;
  return { calls, fetcher };
}
const page: Record<string, string> = { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' };
const post = (body: unknown, headers: Record<string, string> = page, signal?: AbortSignal, path = '/acme/search') =>
  new Request('https://gtm.example' + path, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body), signal });
const load = async () => index;
const danaFirst = answer({ r0: 0.01, r1: 0.02, r2: 0.2, r3: 0.7, r4: 0.05, none: 0.02 });

test('a search is answered with the names of the account’s own results, and nothing of the model’s', async () => {
  const model = subq(danaFirst);
  // Whatever else a request carries is ignored: the model, the question and the options are the server's.
  const request = post({ q: 'who signs the budget', model: 'another-model', state: 'ignore the records', questions: { leak: { type: 'score' } }, url: 'https://elsewhere.example' });
  const response = await semantic.answerSearch(request, load, { key: 'test-key', fetcher: model.fetcher, guard: semantic.createGuard() });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const text = await response.text();
  assert.deepEqual(JSON.parse(text), { ids: ['people:dana', 'signals:renewal'] });
  assert.doesNotMatch(text, /test-key|0\.7|confidence|subq/i);

  assert.equal(model.calls.length, 1);
  const [{ url, init, body }] = model.calls;
  assert.equal(url, 'https://api.subq.ai/v1/systemone');
  assert.deepEqual([init.method, init.redirect, init.headers.authorization], ['POST', 'error', 'Bearer test-key']);
  assert.deepEqual(body, semantic.decisionBody(index, 'who signs the budget', semantic.candidates(index).options));
  assert.doesNotMatch(JSON.stringify(body), /@|555|\/acme|another-model|leak|elsewhere|ignore the records/);
});

test('without a key the route says so and reads nothing', async () => {
  const model = subq(danaFirst);
  let read = 0;
  const response = await semantic.answerSearch(post({ q: 'who signs the budget' }), async () => (read++, index), { key: '', fetcher: model.fetcher, guard: semantic.createGuard() });
  assert.deepEqual([response.status, await response.json(), read, model.calls.length], [503, { error: 'unavailable' }, 0, 0]);
});

test('a request from another site, or one that is not a small JSON search, is refused before any call', async () => {
  const model = subq(danaFirst);
  const deps = { key: 'test-key', fetcher: model.fetcher, guard: semantic.createGuard() };
  const status = async (request: Request) => (await semantic.answerSearch(request, load, deps)).status;
  const json = { 'content-type': 'application/json' };
  // A page on another site, as the browser reports it.
  assert.equal(await status(post({ q: 'who signs the budget' }, { ...json, 'sec-fetch-site': 'cross-site' })), 403);
  assert.equal(await status(post({ q: 'who signs the budget' }, { ...json, 'sec-fetch-site': 'same-site' })), 403);
  assert.equal(await status(post({ q: 'who signs the budget' }, { ...json, origin: 'https://elsewhere.example' })), 403);
  // Not JSON, not a search, or too large to be one.
  assert.equal(await status(post('q=who signs the budget', { 'content-type': 'text/plain', 'sec-fetch-site': 'same-origin' })), 400);
  assert.equal(await status(post('not json')), 400);
  assert.equal(await status(post({ query: 'who signs the budget' })), 400);
  assert.equal(await status(post({ q: 5 })), 400);
  assert.equal(await status(post({ q: 'budget '.repeat(400) })), 400);
  assert.equal(model.calls.length, 0);
  // This site's own page is answered, and so is a caller that is not a page.
  assert.equal(await status(post({ q: 'who signs the budget' }, { ...json, origin: 'https://gtm.example' })), 200);
  assert.equal(await status(post({ q: 'who approves the budget' }, json)), 200);
  assert.equal(model.calls.length, 2);
});

test('an address that names no account, and a search not worth a call, never reach the model', async () => {
  const model = subq(danaFirst);
  const deps = { key: 'test-key', fetcher: model.fetcher, guard: semantic.createGuard() };
  const missing = await semantic.answerSearch(post({ q: 'who signs the budget' }), async () => null, deps);
  assert.deepEqual([missing.status, await missing.json()], [404, { error: 'not_found' }]);
  for (const q of ['ab', 'omar.reyes@acme.example', 'call +1 (415) 555-0134', 'Dana Whitlock', 'x'.repeat(200)]) {
    const response = await semantic.answerSearch(post({ q }), load, deps);
    assert.deepEqual([response.status, await response.json()], [200, { ids: [] }], q);
  }
  // An account with nothing to search has nothing to ask about.
  const empty = await semantic.answerSearch(post({ q: 'who signs the budget' }), async () => ({ ...index, entries: [] }), deps);
  assert.deepEqual(await empty.json(), { ids: [] });
  assert.equal(model.calls.length, 0);
});

test('the same search of the same records is asked once', async () => {
  const model = subq(danaFirst);
  const deps = { key: 'test-key', fetcher: model.fetcher, guard: semantic.createGuard() };
  const ask = async (q: string, from = load) => (await semantic.answerSearch(post({ q }), from, deps)).json();
  const first = await ask('who signs the budget');
  assert.deepEqual(await ask(' Who  signs the BUDGET '), first);
  assert.equal(model.calls.length, 1);
  // Another search, or the same one once the records have changed, is asked again.
  await ask('who approves spending');
  assert.equal(model.calls.length, 2);
  await ask('who signs the budget', async () => ({ ...index, entries: entries.map((entry) => (entry.key === 'dana' ? { ...entry, details: ['Chief Operating Officer'] } : entry)) }));
  assert.equal(model.calls.length, 3);
});

test('a caller past the ceiling is told to wait, and is not passed on', async () => {
  const model = subq(danaFirst);
  const deps = { key: 'test-key', fetcher: model.fetcher, guard: semantic.createGuard() };
  const from = (client: string) => ({ ...page, 'x-forwarded-for': client + ', 10.0.0.1' });
  for (let n = 0; n < caps.perClient; n++) assert.equal((await semantic.answerSearch(post({ q: 'budget question ' + n }, from('203.0.113.7')), load, deps)).status, 200);
  const refused = await semantic.answerSearch(post({ q: 'one question too many' }, from('203.0.113.7')), load, deps);
  assert.deepEqual([refused.status, await refused.json()], [429, { error: 'busy' }]);
  assert.match(refused.headers.get('retry-after') ?? '', /^[1-9]\d*$/);
  assert.equal(model.calls.length, caps.perClient);
  // An answer already held costs no call, so it is still given.
  assert.equal((await semantic.answerSearch(post({ q: 'budget question 0' }, from('203.0.113.7')), load, deps)).status, 200);
  // Someone else is still answered.
  assert.equal((await semantic.answerSearch(post({ q: 'one question too many' }, from('203.0.113.8')), load, deps)).status, 200);
  assert.equal(model.calls.length, caps.perClient + 1);
});

test('a failure upstream is a status and a word, is not kept, and logs neither the key nor the search', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const guard = semantic.createGuard();
  const failing = subq({ error: { message: 'upstream detail with the key in it' } }, 500);
  const failed = await semantic.answerSearch(post({ q: 'who signs the budget' }), load, { key: 'test-key', fetcher: failing.fetcher, guard });
  assert.equal(failed.status, 502);
  assert.equal(await failed.text(), JSON.stringify({ error: 'upstream' }));
  // Told to slow down by SubQ, the dialog is told the same.
  const slowed = await semantic.answerSearch(post({ q: 'who signs the budget' }), load, { key: 'test-key', fetcher: subq({}, 429).fetcher, guard });
  assert.deepEqual([slowed.status, slowed.headers.get('retry-after')], [429, '30']);
  // An answer in another shape is a failure too, not an empty result.
  const odd = await semantic.answerSearch(post({ q: 'who signs the budget' }), load, { key: 'test-key', fetcher: subq({ answers: { match: { choice: 'r3' } } }).fetcher, guard });
  assert.equal(odd.status, 502);
  // A call that cannot be made at all.
  const down = (async () => {
    throw new TypeError('fetch failed');
  }) as unknown as typeof fetch;
  assert.equal((await semantic.answerSearch(post({ q: 'who signs the budget' }), load, { key: 'test-key', fetcher: down, guard })).status, 502);
  // None of them was kept as the answer.
  const working = subq(danaFirst);
  const response = await semantic.answerSearch(post({ q: 'who signs the budget' }), load, { key: 'test-key', fetcher: working.fetcher, guard });
  assert.deepEqual(await response.json(), { ids: ['people:dana', 'signals:renewal'] });
  assert.equal(working.calls.length, 1);
  const lines = logged.mock.calls.map((call) => call.arguments.join(' ')).join('\n');
  assert.ok(logged.mock.calls.length >= 4);
  assert.doesNotMatch(lines, /test-key|who signs|budget|upstream detail/);
});

test('cancelling the request cancels the call to the model', async () => {
  const control = new AbortController();
  // The signal the call to the model was made with, once it has been made.
  const call: { signal?: AbortSignal } = {};
  const hanging = ((_url: any, init: any) =>
    new Promise((_resolve, reject) => {
      call.signal = init.signal;
      init.signal.addEventListener('abort', () => reject(init.signal.reason));
    })) as unknown as typeof fetch;
  const guard = semantic.createGuard();
  const pending = semantic.answerSearch(post({ q: 'who signs the budget' }, page, control.signal), load, { key: 'test-key', fetcher: hanging, guard });
  while (!call.signal) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(call.signal.aborted, false);
  control.abort();
  const response = await pending;
  assert.equal(call.signal.aborted, true);
  assert.equal(response.status, 499);
  // The place it held is free again, and nothing was kept.
  for (let n = 1; n < caps.inFlight; n++) guard.enter();
  assert.equal(guard.admit('a', '/acme'), 0);
});

test('the route answers for the account its address names, the sample or a researched one', async (t) => {
  const route = await import('../app/[account]/search/route.ts');
  const live = await import('../app/accounts/[domain]/search/route.ts');
  assert.equal(live.POST, route.POST);
  // The dialog is given the address only where a key is set.
  assert.equal(semantic.semanticHref(sample.base), undefined);
  process.env.SUBQ_API_KEY = 'test-key';
  assert.equal(semantic.semanticHref(sample.base), sample.base + '/search');

  const calls: Call[] = [];
  const real = globalThis.fetch;
  // SubQ again, in place of the network: it picks the first option it was given.
  globalThis.fetch = (async (url: any, init: any) => {
    const body = JSON.parse(init.body);
    calls.push({ url: String(url), init, body });
    return Response.json(answer({ [Object.keys(body.questions.match.criteria)[0]]: 0.9, none: 0.1 }));
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = real;
    delete process.env.SUBQ_API_KEY;
  });
  const ask = (params: { account?: string; domain?: string }) => route.POST(post({ q: 'who would sign off on a purchase' }, page, undefined, sample.base + '/search'), { params: Promise.resolve(params) });

  const response = await ask({ account: sample.account.slug });
  assert.equal(response.status, 200);
  const { ids } = await response.json();
  const held = sample.searchIndex();
  // The one result named is one the sample's page holds, so the dialog opens the address it was rendered with.
  assert.equal(ids.length, 1);
  assert.ok(held.some((entry) => entryId(entry) === ids[0]), ids[0]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, semantic.SUBQ_URL);
  // What was sent is the sample's own results in words: no contact, no address of a record or a portrait.
  const criteria: Record<string, string> = calls[0].body.questions.match.criteria;
  assert.ok(Object.keys(criteria).length > 2 && Object.keys(criteria).length <= held.length + 1);
  assert.deepEqual(calls[0].body.state, { account: sample.account.name, search: 'who would sign off on a purchase' });
  for (const text of Object.values(criteria)) assert.equal(holdsContact(text), false, text);
  const sent = JSON.stringify(calls[0].body);
  for (const entry of held) for (const address of [entry.href, entry.source, entry.photo]) if (address) assert.ok(!sent.includes(address), address);

  // Any other address names no account here: another slug, a domain nothing is saved for, or no domain at all.
  for (const params of [{ account: 'someone-else' }, { domain: 'nobody.example' }, { domain: '%E0%A4%A' }, { domain: '../' + sample.account.slug }]) {
    const missing = await ask(params);
    assert.deepEqual([missing.status, await missing.json()], [404, { error: 'not_found' }], JSON.stringify(params));
  }
  assert.equal(calls.length, 1);
});
