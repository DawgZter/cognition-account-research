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
// The settings a search is asked with are the ones in the code, whatever the shell running this has set.
for (const name of ['SEMANTIC_PART_OPTIONS', 'SEMANTIC_PARTS', 'SEMANTIC_ADVANCE', 'SEMANTIC_ADVANCE_MOST', 'SEMANTIC_FINAL_OPTIONS', 'SEMANTIC_AT_ONCE']) delete process.env[name];
const { entryId, holdsContact, searchOrder, semanticDeadline, semanticOrder, semanticQuery, withoutContacts } = await import('./search.ts');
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
  // No option outgrows its allowance. Text past the first option is asked about in further ones, all of
  // them the same record's, and no more of them than one record may have.
  const long = semantic.candidates({ ...index, entries: [{ scope: 'signals', key: 'long', title: 'Long', details: ['word '.repeat(200)] }] });
  assert.equal(long.options.r0.length, semantic.limits.optionChars);
  assert.ok(long.ids.length > 1 && long.ids.length <= semantic.limits.passages + 1);
  assert.deepEqual([...new Set(long.ids)], ['signals:long']);
  assert.deepEqual(Object.keys(long.options), long.ids.map((_, n) => 'r' + n));
  for (const text of Object.values(long.options)) assert.ok(text.length <= semantic.limits.optionChars, text);
  for (const text of Object.values(long.options).slice(1)) assert.ok(text.startsWith('Signals: Long · … word'), text);
});

// A post as an account holds it: the passage it is cited for under its author's name, and the whole of it
// as text the row shows on a match. What sets this one apart is its last sentence, and no other record
// of the account says anything of the kind.
const said = [
  'Our release pipeline is the slowest part of shipping.',
  'Every merge waits forty minutes for a runner that someone has to restart by hand.',
  'Last quarter we lost eleven working days to queue time across the platform group.',
  'I walked the leadership team through the numbers on Tuesday and nobody argued.',
  'Reach me at priya.nair@acme.example or +1 (415) 555-0199 if you want the slides.',
  'The plan has three parts and the first one is already funded.',
  'We are standardising on one build cache for every service.',
  'We are hiring two engineers to own developer tooling.',
  'We are moving every nightly build off Jenkins by the end of the quarter.',
];
const late = said.at(-1)!;
const longPost = { scope: 'posts', key: 'pipeline', title: 'Priya Nair', details: [said[0]], more: [said.join(' ')], tag: 'Reply', meta: '2d', href: '/acme/signals/freeze?evidence=pipeline' };
const withPost = { ...index, scopes: [...scopes, ['posts', 'Posts'] as [string, string]], entries: [...entries, longPost] };

test('a sentence at the end of a long post is among the options, under the post it belongs to', () => {
  // The sentence is the post's alone, and it lies past what one option holds.
  for (const entry of entries) assert.doesNotMatch(JSON.stringify(entry), /jenkins/i);
  assert.ok(longPost.more[0].indexOf(late) > semantic.limits.optionChars);

  const { options, ids } = semantic.candidates(withPost);
  const texts = Object.values(options);
  assert.deepEqual(Object.keys(options), ids.map((_, n) => 'r' + n));
  // Every record has its first option before any passage, and the records that were short are as they were.
  assert.deepEqual(ids.slice(0, 6), ['facts:Employees', 'posts:pipeline', 'signals:freeze', 'signals:renewal', 'people:dana', 'people:omar']);
  assert.deepEqual([texts[0], ...texts.slice(2, 6)], Object.values(semantic.candidates(index).options));
  // The post's first option is its text from the start. The line it is cited for is in the whole post, so it is not written twice.
  assert.ok(texts[1].startsWith('Posts: Priya Nair · ' + said[0] + ' ' + said[1]), texts[1]);
  assert.equal(texts[1].length, semantic.limits.optionChars);
  assert.ok(!texts[1].includes('Jenkins'));
  // Everything after the records is a passage of the post, named as the post.
  assert.ok(ids.length > 6 && ids.length <= 6 + semantic.limits.passages);
  assert.deepEqual([...new Set(ids.slice(6))], ['posts:pipeline']);
  for (const text of texts.slice(6)) assert.ok(text.startsWith('Posts: Priya Nair · … '), text);
  for (const text of texts) {
    assert.ok(text.length <= semantic.limits.optionChars, text);
    assert.equal(holdsContact(text), false, text);
  }
  // Each sentence of the post is whole in some option, with its contacts taken out, and the last one is in exactly one.
  const ofPost = texts.filter((_, n) => ids[n] === 'posts:pipeline');
  for (const sentence of said) assert.ok(ofPost.some((text) => text.includes(withoutContacts(sentence))), sentence);
  const holding = texts.filter((text) => text.includes(late));
  assert.equal(holding.length, 1);
  assert.equal(ids[texts.indexOf(holding[0])], 'posts:pipeline');
  // What follows the post's words on its row is still said: it ends the last passage.
  assert.ok(texts.at(-1)!.endsWith(late + ' · Reply · 2d'), texts.at(-1));
  const sent = JSON.stringify(semantic.decisionBody(withPost, 'who is replacing their build server', options));
  assert.doesNotMatch(sent, /@|555|\/acme|evidence|pipeline"/);
});

test('passages give way before records, and the tail of the largest scope before the passages kept room for', () => {
  const chart = Array.from({ length: 2600 }, (_, n) => ({ scope: 'org', key: 'p' + n, title: 'Person ' + n, details: ['Engineer'] }));
  const posts = Array.from({ length: 100 }, (_, n) => ({ scope: 'posts', key: 'x' + n, title: 'Post ' + n, details: [], more: ['word '.repeat(300)] }));
  const { options, ids } = semantic.candidates({ base: '/big', name: 'Big', scopes: [['org', 'Org chart'], ['posts', 'Posts']], entries: [...chart, ...posts] });
  const texts = Object.values(options);
  const most = semantic.limits.options - 1;
  // The endpoint's ceilings hold whatever the records are.
  assert.ok(ids.length <= most);
  assert.equal(texts.length, ids.length);
  assert.ok(texts.join('').length <= semantic.limits.inputChars);
  // Each record is asked about once before any is asked about twice: the posts, the smaller scope, then the chart from its top.
  const records = new Set(ids).size;
  assert.equal(new Set(ids.slice(0, records)).size, records);
  assert.deepEqual(ids.slice(0, 100), posts.map(entryId));
  assert.deepEqual(ids.slice(100, records), chart.slice(0, records - 100).map(entryId));
  // The passages are the posts', a first one for every post before a second for any, and they have a bounded part of the question.
  const passages = ids.slice(records);
  assert.deepEqual(passages.slice(0, 100), posts.map(entryId));
  assert.ok(passages.every((id) => id.startsWith('posts:')));
  assert.ok(passages.length > 100 && passages.length <= Math.floor(most * semantic.limits.passageShare));
  // The chart gave up its tail, not its place: most of it is still in the question.
  assert.ok(records - 100 >= most - 100 - Math.floor(most * semantic.limits.passageShare));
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

test('a record asked about by several passages is one result, placed by what they hold together', () => {
  // `b` has three options. No one of them beats `a`, and together they do: it is named once, and first.
  assert.deepEqual(semantic.readAnswer(answer({ r0: 0.3, r1: 0.1, r2: 0.25, r3: 0.05, none: 0.05 }), ['a', 'b', 'b', 'b']), ['b', 'a']);
  // Its options need not sit together in the question.
  assert.deepEqual(semantic.readAnswer(answer({ r0: 0.2, r1: 0.35, r2: 0.3, none: 0.1 }), ['b', 'a', 'b']), ['b', 'a']);
  // Holding many options is not standing out. On an even split a record with four of forty has a tenth of
  // the belief, and no option of it has more than any other.
  const forty = [...Array.from({ length: 36 }, (_, n) => 'id' + n), 'long', 'long', 'long', 'long'];
  assert.deepEqual(semantic.readAnswer(answer(Object.fromEntries(forty.map((_, n) => ['r' + n, 1 / 40]))), forty), []);
  // One passage that stands out is enough, and the record's other options add nothing of their own.
  assert.deepEqual(semantic.readAnswer(answer({ r38: 0.6, r3: 0.2, none: 0.1 }), forty), ['long', 'id3']);
  // A long answer is still cut to the dialog's dozen results, not a dozen options.
  const pairs = Array.from({ length: 2000 }, (_, n) => 'id' + (n >> 1));
  const leading = Object.fromEntries(Array.from({ length: 40 }, (_, n) => ['r' + n, 0.02]));
  assert.deepEqual(semantic.readAnswer(answer({ ...leading, none: 0.1 }), pairs), Array.from({ length: semantic.limits.results }, (_, n) => 'id' + n));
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
const noRecord = 'No record relates to the search.';
const criteriaOf = (call: Call): Record<string, string> => call.body.questions.match.criteria;
// SubQ in place of the network, as a reader: it believes in an option by the words the option holds.
// `weigh` says how much, and what is left of one whole is its belief in "no record". It answers a turn
// after it is asked, and counts the questions waiting on it: `open` now, `most` at any time, and for each
// question how many were waiting when it arrived. `fail` gives a question a status in place of an answer.
function reader(weigh: (text: string) => number, fail: (n: number, call: Call) => number | undefined = () => undefined) {
  const calls: Call[] = [];
  const flight = { open: 0, most: 0, before: [] as number[] };
  const fetcher = (async (url: any, init: any) => {
    const call = { url: String(url), init, body: JSON.parse(init.body) };
    const n = calls.push(call) - 1;
    flight.before.push(flight.open);
    flight.most = Math.max(flight.most, ++flight.open);
    await new Promise((resolve) => setImmediate(resolve));
    flight.open--;
    const status = fail(n, call);
    if (status) return Response.json({}, { status });
    const held = Object.entries(criteriaOf(call))
      .filter(([name]) => name !== 'none')
      .map(([name, text]): [string, number] => [name, weigh(text)])
      .filter(([, p]) => p > 0);
    const total = held.reduce((sum, [, p]) => sum + p, 0);
    const scale = total > 1 ? 1 / total : 1;
    return Response.json(answer({ ...Object.fromEntries(held.map(([name, p]): [string, number] => [name, p * scale])), none: Math.max(0, 1 - total) }));
  }) as typeof fetch;
  return { calls, flight, fetcher };
}
// Belief by the words an option holds, the most any of them is worth.
const byWords = (worth: Record<string, number>) => (text: string) => Math.max(0, ...Object.entries(worth).map(([words, p]) => (text.includes(words) ? p : 0)));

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

test('a search answered by the end of a long post finds the post, once', async () => {
  // SubQ in place of the network. It reads the options it was sent and believes most in the one that
  // holds the post's last sentence, some in the post's opening, and some in another record.
  const calls: Call[] = [];
  const fetcher = (async (url: any, init: any) => {
    const body = JSON.parse(init.body);
    calls.push({ url: String(url), init, body });
    const criteria: Record<string, string> = body.questions.match.criteria;
    const named = (holds: string) => Object.keys(criteria).filter((name) => criteria[name].includes(holds));
    const [passage, ...others] = named('Jenkins');
    const [opening] = named('slowest part of shipping');
    const [renewal] = named('Contract renewal due');
    if (!passage || others.length || !opening || !renewal) return Response.json({ error: 'the options are not what the test expects' }, { status: 500 });
    return Response.json(answer({ [passage]: 0.3, [opening]: 0.2, [renewal]: 0.35, r0: 0.05, none: 0.1 }));
  }) as typeof fetch;
  const deps = { key: 'test-key', fetcher, guard: semantic.createGuard() };
  const asked = 'who is replacing their build server';
  // No word of the search is in the post, so the search on text does not find it.
  assert.deepEqual(searchOrder(withPost.entries, asked, [...order, 'posts']), []);

  const response = await semantic.answerSearch(post({ q: asked }), async () => withPost, deps);
  assert.equal(response.status, 200);
  // The post leads: its two options hold more together than the record that holds the most in one. It is named once.
  assert.deepEqual(await response.json(), { ids: ['posts:pipeline', 'signals:renewal'] });

  // What SubQ was sent is the question `candidates` builds, with the last sentence in one option of the post's.
  assert.equal(calls.length, 1);
  const { options, ids } = semantic.candidates(withPost);
  assert.deepEqual(calls[0].body, semantic.decisionBody(withPost, asked, options));
  const criteria: Record<string, string> = calls[0].body.questions.match.criteria;
  const holding = Object.keys(criteria).filter((name) => criteria[name].includes(late));
  assert.equal(holding.length, 1);
  assert.equal(ids[Number(holding[0].slice(1))], 'posts:pipeline');
  assert.ok(Number(holding[0].slice(1)) >= withPost.entries.length, holding[0]);
  assert.doesNotMatch(JSON.stringify(calls[0].body), /@|555|\/acme|evidence/);

  // The same search of the same records is still asked once, and a post whose end says something else is asked again.
  assert.deepEqual(await (await semantic.answerSearch(post({ q: asked }), async () => withPost, deps)).json(), { ids: ['posts:pipeline', 'signals:renewal'] });
  assert.equal(calls.length, 1);
  const edited = { ...withPost, entries: withPost.entries.map((entry) => (entry.key === 'pipeline' ? { ...entry, more: [said.join(' ').replace('Jenkins', 'Jenkins and Bamboo')] } : entry)) };
  assert.equal((await semantic.answerSearch(post({ q: asked }), async () => edited, deps)).status, 200);
  assert.equal(calls.length, 2);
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

// ---------------------------------------------------------------- Asking in parts
test('the settings a search is asked with are the code’s, then the environment’s, and stay inside their ranges', () => {
  const { tuning, limits } = semantic;
  assert.deepEqual(semantic.tuned({}), tuning);
  // A part is small, a comparison no larger than a part, and a part sends on at least what it may.
  assert.ok(tuning.partOptions >= 8 && tuning.partOptions <= 64);
  assert.ok(tuning.finalOptions <= tuning.partOptions && tuning.advance >= 1 && tuning.advanceMost >= tuning.advance);
  // A search is a few questions and one more, and the one more holds whatever each of the few may send on.
  assert.ok(tuning.parts >= 4 && tuning.parts <= 16 && tuning.parts * tuning.advanceMost <= tuning.finalOptions);
  const env = { SEMANTIC_PART_OPTIONS: '64', SEMANTIC_PARTS: '6', SEMANTIC_ADVANCE: '3', SEMANTIC_ADVANCE_MOST: '5', SEMANTIC_FINAL_OPTIONS: '0', SEMANTIC_AT_ONCE: ' 4 ' };
  assert.deepEqual(semantic.tuned(env), { partOptions: 64, parts: 6, advance: 3, advanceMost: 5, finalOptions: 0, atOnce: 4 });
  // What is not a whole number is not a setting.
  assert.deepEqual(semantic.tuned({ SEMANTIC_PART_OPTIONS: 'many', SEMANTIC_PARTS: 'few', SEMANTIC_ADVANCE: '-1', SEMANTIC_AT_ONCE: '2.5', SEMANTIC_FINAL_OPTIONS: '' }), tuning);
  // One outside its range is brought to the nearest end, and a part never sends on fewer than it must.
  assert.deepEqual(semantic.tuned({ SEMANTIC_PART_OPTIONS: '999999', SEMANTIC_PARTS: '0', SEMANTIC_AT_ONCE: '0', SEMANTIC_ADVANCE: '4', SEMANTIC_ADVANCE_MOST: '1' }), { ...tuning, partOptions: limits.options - 1, parts: 1, atOnce: 1, advance: 4, advanceMost: 4 });
  assert.equal(semantic.tuned({ SEMANTIC_PARTS: '999' }).parts, 64);
  // What a caller passes is over both.
  assert.equal(semantic.tuned({ SEMANTIC_PART_OPTIONS: '64' }, { partOptions: 8 }).partOptions, 8);
});

test('the parts of a question hold every option once, dealt in turn, and one part is the question itself', () => {
  const whole = semantic.candidates(withPost);
  // What fits one question is asked as it always was.
  const [only, ...more] = semantic.partsOf(whole);
  assert.equal(more.length, 0);
  assert.deepEqual([only.options, only.ids], [whole.options, whole.ids]);
  assert.deepEqual(Object.keys(only.options), Object.keys(whole.options));
  // Dealt into parts of three: the first option to the first part, the second to the second, and round again.
  const parts = semantic.partsOf(whole, 3, whole.ids.length);
  assert.equal(parts.length, Math.ceil(whole.ids.length / 3));
  parts.forEach((part, k) => {
    assert.ok(part.ids.length <= 3 && part.ids.length >= Math.floor(whole.ids.length / parts.length));
    assert.deepEqual(Object.keys(part.options), part.ids.map((_, n) => 'r' + n));
    assert.deepEqual(part.at, part.ids.map((_, n) => k + n * parts.length));
    part.at.forEach((at, n) => assert.deepEqual([part.options['r' + n], part.ids[n]], [whole.options['r' + at], whole.ids[at]]));
  });
  assert.deepEqual(parts.flatMap((part) => part.at).sort((a, b) => a - b), whole.ids.map((_, n) => n));
  // The post's passages are spread over the parts, each still under the post's name.
  assert.ok(new Set(parts.filter((part) => part.ids.includes('posts:pipeline')).map((part) => parts.indexOf(part))).size > 1);

  // There are no more parts than a search may have. Held to two, the same options are dealt into two
  // wider parts and every one of them is still there, and held to one they are the question itself.
  const two = semantic.partsOf(whole, 3, 2);
  assert.deepEqual([two.length, two.flatMap((part) => part.at).sort((a, b) => a - b)], [2, whole.ids.map((_, n) => n)]);
  assert.ok(Math.abs(two[0].ids.length - two[1].ids.length) <= 1);
  assert.deepEqual(semantic.partsOf(whole, 3, 1).map((part) => [part.options, part.ids]), [[whole.options, whole.ids]]);

  // An account the size of the one measured keeps the four questions of about thirty-one it was measured with.
  const measured = { options: Object.fromEntries(Array.from({ length: 123 }, (_, n) => ['r' + n, 'Option ' + n])), ids: Array.from({ length: 123 }, (_, n) => 'org:p' + n) };
  assert.deepEqual(semantic.partsOf(measured).map((part) => part.ids.length), [31, 31, 31, 30]);

  // The largest account one search may ask about: as many parts as a search may have and no more, each
  // wider than a part of a smaller account, even in size, and between them every option.
  const chart = Array.from({ length: 2600 }, (_, n) => ({ scope: 'org', key: 'p' + n, title: 'Person ' + n, details: ['Engineer'] }));
  const large = semantic.candidates({ base: '/big', name: 'Big', scopes: [['org', 'Org chart']], entries: chart });
  const big = semantic.partsOf(large);
  const sizes = big.map((part) => part.ids.length);
  assert.equal(large.ids.length, semantic.limits.options - 1);
  assert.equal(big.length, semantic.tuning.parts);
  assert.ok(Math.min(...sizes) > semantic.tuning.partOptions && Math.max(...sizes) - Math.min(...sizes) <= 1);
  assert.deepEqual(big.flatMap((part) => part.at).sort((a, b) => a - b), large.ids.map((_, n) => n));
  assert.deepEqual(big.flatMap((part) => Object.values(part.options)).sort(), Object.values(large.options).sort());
});

// An account the size of a researched one: over a hundred records, so more options than one small question
// holds. Two of its records are long, and what answers a search is late in each: the post above, and an
// archived job posting whose sixth sentence says what no other record does.
const posting = [
  'Acme is hiring a Staff Site Reliability Engineer for the platform group.',
  'You will join a team of six that runs the services every product team depends on.',
  'The role is remote within Europe, with two team weeks a year in Lisbon.',
  'You have run production systems at scale and you write things down.',
  'You will carry the pager one week in six.',
  'You will retire the cron hosts and move every scheduled job to a durable workflow engine.',
  'Apply with a short note about an outage you learned from.',
];
const job = { scope: 'sources', key: 'job-sre', title: 'Staff Site Reliability Engineer', details: ['Archived job posting'], more: [posting.join(' ')], meta: 'Archived' };
const wide = {
  base: '/acme',
  name: 'Acme',
  scopes: [...withPost.scopes, ['sources', 'Sources'], ['org', 'Org chart']] as [string, string][],
  entries: [
    ...withPost.entries,
    job,
    ...Array.from({ length: 6 }, (_, n) => ({ scope: 'posts', key: 'note' + n, title: 'Author ' + n, details: ['Notes from the roadmap review, part ' + n], tag: 'Post' })),
    ...Array.from({ length: 100 }, (_, n) => ({ scope: 'org', key: 'p' + n, title: 'Person ' + n, details: ['Engineer'] })),
  ],
};
const wideOrder = wide.scopes.map(([key]) => key);

test('a large account is asked in parts at once and then compared, and every option is still read', async () => {
  const whole = semantic.candidates(wide);
  const parts = semantic.partsOf(whole);
  assert.ok(whole.ids.length > 100 && parts.length >= 3, String(whole.ids.length));
  const texts = Object.values(whole.options);
  // The words that answer are each in one option, and it is a passage: past the first option of its record.
  const holding = (words: string) => texts.filter((text) => text.includes(words));
  for (const words of ['Jenkins', 'durable workflow engine']) {
    assert.equal(holding(words).length, 1, words);
    assert.match(holding(words)[0], / · … /);
  }
  assert.equal(whole.ids[texts.indexOf(holding('durable workflow engine')[0])], 'sources:job-sre');

  const asked = 'who is replacing their build server';
  assert.deepEqual(searchOrder(wide.entries, asked, wideOrder), []);
  const model = reader(byWords({ Jenkins: 0.6, 'slowest part of shipping': 0.3, 'Contract renewal due': 0.2 }));
  const deps = { key: 'test-key', fetcher: model.fetcher, guard: semantic.createGuard() };
  const response = await semantic.answerSearch(post({ q: asked }), async () => wide, deps);
  assert.equal(response.status, 200);
  // The post is found by its last sentence, and named once though its opening spoke for it too.
  assert.deepEqual(await response.json(), { ids: ['posts:pipeline', 'signals:renewal'] });

  // One question for each part, all waiting on the model together, then the comparison alone.
  assert.equal(model.calls.length, parts.length + 1);
  assert.equal(model.flight.most, parts.length);
  assert.equal(model.flight.before.at(-1), 0);
  const heats = model.calls.slice(0, parts.length);
  assert.deepEqual(heats.map(criteriaOf), parts.map((part) => ({ ...part.options, none: noRecord })));
  // Between them the parts hold the whole question: each option once, none left out for the words typed.
  assert.deepEqual(heats.flatMap((call) => Object.entries(criteriaOf(call)).filter(([name]) => name !== 'none').map(([, text]) => text)).sort(), [...texts].sort());
  for (const call of model.calls) {
    assert.deepEqual(call.body, semantic.decisionBody(wide, asked, Object.fromEntries(Object.entries(criteriaOf(call)).filter(([name]) => name !== 'none'))));
    assert.deepEqual([call.url, call.init.headers.authorization], [semantic.SUBQ_URL, 'Bearer test-key']);
    assert.doesNotMatch(JSON.stringify(call.body), /@|555|\/acme|evidence/);
  }
  // The comparison holds each record that stood out once, as the option that spoke for it: the post is
  // there as the passage with its last sentence, not as its opening.
  const compared = criteriaOf(model.calls.at(-1)!);
  assert.deepEqual(Object.keys(compared), ['r0', 'r1', 'none']);
  assert.equal(compared.r0, whole.options['r' + whole.ids.indexOf('signals:renewal')]);
  assert.equal(compared.r1, holding('Jenkins')[0]);

  // The same search is asked once, and another reads the whole account again: here the archived posting.
  assert.deepEqual(await (await semantic.answerSearch(post({ q: asked }), async () => wide, deps)).json(), { ids: ['posts:pipeline', 'signals:renewal'] });
  assert.equal(model.calls.length, parts.length + 1);
  const other = reader(byWords({ 'durable workflow engine': 0.7 }));
  const jobs = 'what will run their scheduled work';
  assert.deepEqual(searchOrder(wide.entries, jobs, wideOrder), []);
  const found = await semantic.answerSearch(post({ q: jobs }), async () => wide, { ...deps, fetcher: other.fetcher });
  assert.deepEqual(await found.json(), { ids: ['sources:job-sre'] });
  assert.equal(other.calls.length, parts.length + 1);
  assert.deepEqual(criteriaOf(other.calls.at(-1)!), { r0: holding('durable workflow engine')[0], none: noRecord });

  // A search nothing answers is asked of every part and of no comparison: there is nothing to compare.
  const nothing = reader(() => 0);
  const empty = await semantic.answerSearch(post({ q: 'something no record is about' }), async () => wide, { ...deps, fetcher: nothing.fetcher });
  assert.deepEqual([empty.status, await empty.json(), nothing.calls.length], [200, { ids: [] }, parts.length]);

  // Set to hold every option, one question is asked, the one `candidates` builds. It is the measure the parts are held against.
  const single = reader(byWords({ Jenkins: 0.6, 'Contract renewal due': 0.2 }));
  const one = await semantic.answerSearch(post({ q: asked }), async () => wide, { key: 'test-key', fetcher: single.fetcher, guard: semantic.createGuard(), tuning: { partOptions: semantic.limits.options } });
  assert.deepEqual(await one.json(), { ids: ['posts:pipeline', 'signals:renewal'] });
  assert.equal(single.calls.length, 1);
  assert.deepEqual(single.calls[0].body, semantic.decisionBody(wide, asked, whole.options));
});

// Twelve short records of one scope, asked in parts of four: F0, F3, F6 and F9 share the first part,
// F1, F4, F7 and F10 the second, and the rest the third.
const dozen = { base: '/dozen', name: 'Dozen', scopes: [['facts', 'Facts']] as [string, string][], entries: Array.from({ length: 12 }, (_, n) => ({ scope: 'facts', key: 'F' + n, title: 'F' + n, details: ['v' + n] })) };
const fact = (n: number) => 'Facts: F' + n + ' · v' + n;
const worth = (held: Record<number, number>) => byWords(Object.fromEntries(Object.entries(held).map(([n, p]) => [fact(Number(n)), p])));
const fours = { partOptions: 4, advance: 1, advanceMost: 3 };
const asksDozen = (model: { fetcher: typeof fetch }, tuning: Record<string, number>, guard = semantic.createGuard(), q = 'which figure matters most') =>
  semantic.answerSearch(post({ q }), async () => dozen, { key: 'test-key', fetcher: model.fetcher, guard, tuning });

test('a search several records answer keeps the ones that shared a part, and a part with no answer still sends its nearest', async () => {
  const parts = semantic.partsOf(semantic.candidates(dozen), 4);
  assert.deepEqual(parts.map((part) => part.ids.join(' ')), ['facts:F0 facts:F3 facts:F6 facts:F9', 'facts:F1 facts:F4 facts:F7 facts:F10', 'facts:F2 facts:F5 facts:F8 facts:F11']);
  // Three records answer and all three sit in the first part. The second part has one faint record, the third none.
  const held = { 0: 0.5, 3: 0.3, 6: 0.15, 1: 0.05 };
  const model = reader(worth(held));
  const response = await asksDozen(model, fours);
  assert.deepEqual(await response.json(), { ids: ['facts:F0', 'facts:F3', 'facts:F6'] });
  assert.deepEqual(model.calls.slice(0, 3).map(criteriaOf), parts.map((part) => ({ ...part.options, none: noRecord })));
  assert.deepEqual([model.calls.length, model.flight.most, model.flight.before[3]], [4, 3, 0]);
  // The first part sent all three, being results by its own answer. The second sent its likeliest though
  // it believed in "no record", and the comparison is where that record was weighed. They are compared in
  // the order the whole question had them.
  assert.deepEqual(criteriaOf(model.calls[3]), { r0: fact(0), r1: fact(1), r2: fact(3), r3: fact(6), none: noRecord });

  // Held to one record a part, the same search loses two of its three answers.
  const narrow = reader(worth(held));
  assert.deepEqual(await (await asksDozen(narrow, { ...fours, advanceMost: 1 })).json(), { ids: ['facts:F0'] });
  assert.deepEqual(criteriaOf(narrow.calls[3]), { r0: fact(0), r1: fact(1), none: noRecord });

  // A comparison holds no more than it may: the likeliest of what was sent on, still in the question's order.
  const capped = reader(worth(held));
  assert.deepEqual(await (await asksDozen(capped, { ...fours, finalOptions: 2 })).json(), { ids: ['facts:F0', 'facts:F3'] });
  assert.deepEqual(criteriaOf(capped.calls[3]), { r0: fact(0), r1: fact(3), none: noRecord });

  // No more questions of one search wait on the model than may, and without a comparison the answer is
  // what each part found on its own: a record its part did not call a result is not one.
  const strong = { 0: 0.5, 3: 0.3, 6: 0.15, 1: 0.45 };
  const alone = reader(worth(strong));
  assert.deepEqual(await (await asksDozen(alone, { ...fours, finalOptions: 0, atOnce: 2 })).json(), { ids: ['facts:F0', 'facts:F3', 'facts:F6'] });
  assert.deepEqual([alone.calls.length, alone.flight.most], [3, 2]);
  // Compared, the same record is weighed against the others and is a result.
  const together = reader(worth(strong));
  assert.deepEqual(await (await asksDozen(together, fours)).json(), { ids: ['facts:F0', 'facts:F1', 'facts:F3', 'facts:F6'] });
});

test('a search with a part or its comparison unanswered has no answer, and none is kept for it', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const strong = { 0: 0.5, 3: 0.3, 6: 0.15, 1: 0.45 };
  const full = { ids: ['facts:F0', 'facts:F1', 'facts:F3', 'facts:F6'] };
  const guard = semantic.createGuard();
  // The second part fails. The other two answered, and the search is not answered from them: the dialog
  // keeps an answer for its search, and would keep one that left a third of the account unread. It is
  // told of the failure, as it is when one question fails, and no comparison is asked.
  const partial = reader(worth(strong), (n) => (n === 1 ? 500 : undefined));
  const first = await asksDozen(partial, fours, guard);
  assert.deepEqual([first.status, await first.json(), partial.calls.length], [502, { error: 'upstream' }, 3]);
  // One part told to wait is the search told to wait.
  const held = reader(worth(strong), (n) => (n === 2 ? 429 : undefined));
  const waiting = await asksDozen(held, fours, guard);
  assert.deepEqual([waiting.status, await waiting.json(), waiting.headers.get('retry-after'), held.calls.length], [429, { error: 'busy' }, '30', 3]);
  // The comparison fails, after every part answered. What each part found on its own is not the answer.
  const uncompared = reader(worth(strong), (n) => (n === 3 ? 503 : undefined));
  const second = await asksDozen(uncompared, fours, guard);
  assert.deepEqual([second.status, await second.json(), uncompared.calls.length], [502, { error: 'upstream' }, 4]);
  const unweighed = reader(worth(strong), (n) => (n === 3 ? 429 : undefined));
  const third = await asksDozen(unweighed, fours, guard);
  assert.deepEqual([third.status, await third.json(), third.headers.get('retry-after')], [429, { error: 'busy' }, '30']);
  // None was kept: asked again, the whole account is read, and that answer is.
  const working = reader(worth(strong));
  assert.deepEqual(await (await asksDozen(working, fours, guard)).json(), full);
  assert.deepEqual(await (await asksDozen(working, fours, guard)).json(), full);
  assert.equal(working.calls.length, 4);
  // An answer is the answer of the settings it was asked with.
  assert.deepEqual(await (await asksDozen(working, { ...fours, advanceMost: 1 }, guard)).json(), { ids: ['facts:F0', 'facts:F1'] });
  assert.equal(working.calls.length, 8);

  // With no part answered there is no answer: a status and a word, and no comparison is asked.
  const before = logged.mock.calls.length;
  const down = reader(worth(strong), () => 500);
  const failed = await asksDozen(down, fours, guard, 'which figure is wrong');
  assert.deepEqual([failed.status, await failed.json(), down.calls.length], [502, { error: 'upstream' }, 3]);
  // Three parts failed the same way, and it is said once.
  assert.equal(logged.mock.calls.length, before + 1);
  const slowed = reader(worth(strong), (n) => (n === 2 ? 429 : 500));
  const busy = await asksDozen(slowed, fours, guard, 'which figure is wrong');
  assert.deepEqual([busy.status, await busy.json(), busy.headers.get('retry-after'), slowed.calls.length], [429, { error: 'busy' }, '30', 3]);
  // The place each search held is free again.
  for (let n = 1; n < caps.inFlight; n++) guard.enter();
  assert.equal(guard.admit('a', '/dozen'), 0);
  const lines = logged.mock.calls.map((call) => call.arguments.join(' ')).join('\n');
  assert.match(lines, /SubQ answered 500/);
  assert.doesNotMatch(lines, /test-key|figure|matters|Facts|F\d/);
});

test('cancelling a search asked in parts cancels every part, and parts that run out of time are told so', async (t) => {
  t.mock.method(console, 'error', () => {});
  const signals: AbortSignal[] = [];
  const hanging = ((_url: any, init: any) =>
    new Promise((_resolve, reject) => {
      signals.push(init.signal);
      init.signal.addEventListener('abort', () => reject(init.signal.reason));
    })) as unknown as typeof fetch;
  const guard = semantic.createGuard();
  const control = new AbortController();
  const pending = semantic.answerSearch(post({ q: 'which figure matters most' }, page, control.signal), async () => dozen, { key: 'test-key', fetcher: hanging, guard, tuning: fours });
  while (signals.length < 3) await new Promise((resolve) => setImmediate(resolve));
  assert.ok(signals.every((signal) => !signal.aborted));
  control.abort();
  const cancelled = await pending;
  assert.deepEqual([cancelled.status, signals.length, signals.every((signal) => signal.aborted)], [499, 3, true]);

  // The parts share the first of the search's time. When it ends they are ended, and no comparison is asked.
  signals.length = 0;
  const began = Date.now();
  const late = await semantic.answerSearch(post({ q: 'which figure matters most' }), async () => dozen, { key: 'test-key', fetcher: hanging, guard, tuning: fours, deadlineMs: 300 });
  assert.ok(Date.now() - began >= 150);
  assert.deepEqual([late.status, await late.json(), late.headers.get('retry-after')], [504, { error: 'timeout' }, String(semantic.limits.restSeconds)]);
  assert.equal(signals.length, 3);
  for (const signal of signals) assert.equal((signal.reason as Error)?.name, 'TimeoutError');
  // A part not yet sent when the time ends is not sent at all.
  signals.length = 0;
  const queued = await semantic.answerSearch(post({ q: 'which figure matters most' }), async () => dozen, { key: 'test-key', fetcher: hanging, guard, tuning: { ...fours, atOnce: 1 }, deadlineMs: 300 });
  assert.deepEqual([queued.status, signals.length], [504, 1]);
  // The comparison has what the parts left of the search's time. When that ends the search has no answer.
  // Here the three parts answer and the comparison, the fourth question, is the one left waiting.
  const stalled = reader(worth({ 0: 0.8 }));
  let sent = 0;
  const stalling = ((url: any, init: any) => (++sent <= 3 ? stalled.fetcher(url, init) : hanging(url, init))) as typeof fetch;
  signals.length = 0;
  const uncompared = await semantic.answerSearch(post({ q: 'which figure matters most' }), async () => dozen, { key: 'test-key', fetcher: stalling, guard, tuning: fours, deadlineMs: 300 });
  assert.deepEqual([uncompared.status, await uncompared.json(), sent, signals.length], [504, { error: 'timeout' }, 4, 1]);
  assert.equal((signals[0].reason as Error)?.name, 'TimeoutError');
  // Nothing was kept and the places are free. The record holds more than "no record" does, so it is the answer.
  const working = reader(worth({ 0: 0.8 }));
  assert.deepEqual(await (await asksDozen(working, fours, guard)).json(), { ids: ['facts:F0'] });
  assert.equal(working.calls.length, 4);
  for (let n = 1; n < caps.inFlight; n++) guard.enter();
  assert.equal(guard.admit('a', '/dozen'), 0);
});

test('the largest account is asked in no more questions than a search may be, and a record deep in it is found', async () => {
  const { tuning, limits } = semantic;
  const chart = Array.from({ length: 2600 }, (_, n) => ({ scope: 'org', key: 'p' + n, title: 'Person ' + n, details: [n === 1234 ? 'Owns the build farm' : 'Engineer'] }));
  const big = { base: '/big', name: 'Big', scopes: [['org', 'Org chart']] as [string, string][], entries: chart };
  const whole = semantic.candidates(big);
  const parts = semantic.partsOf(whole);
  assert.deepEqual([whole.ids.length, parts.length], [limits.options - 1, tuning.parts]);
  const model = reader(byWords({ 'Owns the build farm': 0.8 }));
  const asks = (fetcher: typeof fetch, over: Partial<typeof tuning> = {}) =>
    semantic.answerSearch(post({ q: 'who runs continuous integration hardware' }), async () => big, { key: 'test-key', fetcher, guard: semantic.createGuard(), tuning: over });
  const response = await asks(model.fetcher);
  assert.deepEqual([response.status, await response.json()], [200, { ids: ['org:p1234'] }]);
  // As many questions as a search may be asked in and one comparison, however large the account, with no
  // more waiting on the model at once than one search may have.
  assert.deepEqual([model.calls.length, model.flight.most], [tuning.parts + 1, Math.min(tuning.parts, tuning.atOnce)]);
  const optionsOf = (calls: Call[]) => calls.map((call) => Object.entries(criteriaOf(call)).filter(([name]) => name !== 'none').map(([, text]) => text));
  const heats = optionsOf(model.calls.slice(0, parts.length));
  // The questions are wider in place of more, and every option of the account was read, once.
  for (const heat of heats) assert.ok(heat.length > tuning.partOptions && heat.length <= Math.ceil(whole.ids.length / tuning.parts));
  assert.deepEqual(heats.flat().sort(), Object.values(whole.options).sort());
  assert.deepEqual(criteriaOf(model.calls.at(-1)!), { r0: 'Org chart: Person 1234 · Owns the build farm', none: noRecord });

  // Set to fewer questions, a search is fewer calls, and still every option is read and the record found.
  const fewer = reader(byWords({ 'Owns the build farm': 0.8 }));
  assert.deepEqual(await (await asks(fewer.fetcher, { parts: 2 })).json(), { ids: ['org:p1234'] });
  assert.deepEqual([fewer.calls.length, fewer.flight.most], [3, 2]);
  assert.deepEqual(optionsOf(fewer.calls.slice(0, 2)).flat().sort(), Object.values(whole.options).sort());
});

// ---------------------------------------------------------------- Time
test('the server, the browser and the platform give a search times that fit inside one another', async () => {
  const route = await import('../app/[account]/search/route.ts');
  const live = await import('../app/accounts/[domain]/search/route.ts');
  // The server's time for a request is the one the browser's wait was set against.
  assert.equal(semantic.limits.timeoutMs, semanticDeadline.serverMs);
  // The browser waits longer than the server may take, by enough for the request to travel and a server to start.
  // A wait as long as the server's time, or shorter, gives up on answers the server was about to give.
  assert.ok(semanticDeadline.browserMs >= semanticDeadline.serverMs + 2000);
  for (const file of [route, live]) {
    // The platform ends a request at `maxDuration`. The route has to have said "out of time" itself before then.
    assert.ok(file.maxDuration * 1000 >= semanticDeadline.serverMs + 2000, String(file.maxDuration));
    // And the dialog is not left waiting on a request the platform has already ended.
    assert.ok(file.maxDuration * 1000 >= semanticDeadline.browserMs, String(file.maxDuration));
  }
  // The model is asked while most of the time is still left, and told to stop only when little is.
  assert.ok(semantic.limits.leastMs > 0 && semantic.limits.leastMs <= semanticDeadline.serverMs / 2);
  assert.ok(semantic.limits.restSeconds * 1000 > semanticDeadline.browserMs);
});

test('a search the model does not answer in time is told so and how long to wait, and is not kept', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const call: { signal?: AbortSignal } = {};
  const hanging = ((_url: any, init: any) =>
    new Promise((_resolve, reject) => {
      call.signal = init.signal;
      init.signal.addEventListener('abort', () => reject(init.signal.reason));
    })) as unknown as typeof fetch;
  const guard = semantic.createGuard();
  const began = Date.now();
  const response = await semantic.answerSearch(post({ q: 'who signs the budget' }), load, { key: 'test-key', fetcher: hanging, guard, deadlineMs: 200 });
  // The model had the request's time and no more, and the call to it was ended, not left running.
  assert.ok(Date.now() - began >= 150);
  assert.equal(call.signal?.aborted, true);
  assert.equal((call.signal?.reason as Error)?.name, 'TimeoutError');
  assert.deepEqual([response.status, await response.json()], [504, { error: 'timeout' }]);
  // The dialog rests on `retry-after`, so it does not ask again at once for what would run out again.
  assert.equal(response.headers.get('retry-after'), String(semantic.limits.restSeconds));
  // Nothing was kept as the answer and the place it held is free: asked again, the search is answered.
  const working = subq(danaFirst);
  const again = await semantic.answerSearch(post({ q: 'who signs the budget' }), load, { key: 'test-key', fetcher: working.fetcher, guard });
  assert.deepEqual(await again.json(), { ids: ['people:dana', 'signals:renewal'] });
  assert.equal(working.calls.length, 1);
  for (let n = 0; n < caps.inFlight - 1; n++) guard.enter();
  assert.equal(guard.admit('a', '/acme'), 0);
  const lines = logged.mock.calls.map((made) => made.arguments.join(' ')).join('\n');
  assert.match(lines, /did not answer in time/);
  assert.doesNotMatch(lines, /test-key|who signs|budget/);
});

test('reading the account comes out of the same time, and the model is not asked with too little of it left', async (t) => {
  t.mock.method(console, 'error', () => {});
  const model = subq(danaFirst);
  // A clock the check moves by hand: reading the account takes as long as it is told to, and no real time.
  let clock = 0;
  const reading = (ms: number) => async () => {
    clock += ms;
    return index;
  };
  const deps = () => ({ key: 'test-key', fetcher: model.fetcher, guard: semantic.createGuard(), now: () => clock });
  const { serverMs } = semanticDeadline;
  const { leastMs, restSeconds } = semantic.limits;
  // Too little is left: the model is not called, since the call would be ended before it could answer.
  const spent = await semantic.answerSearch(post({ q: 'who signs the budget' }), reading(serverMs - leastMs + 1), deps());
  assert.deepEqual([spent.status, await spent.json(), spent.headers.get('retry-after')], [504, { error: 'timeout' }, String(restSeconds)]);
  assert.equal(model.calls.length, 0);
  // Enough is left: it is asked, and answers.
  const inTime = await semantic.answerSearch(post({ q: 'who signs the budget' }), reading(serverMs - leastMs), deps());
  assert.deepEqual([inTime.status, await inTime.json()], [200, { ids: ['people:dana', 'signals:renewal'] }]);
  assert.equal(model.calls.length, 1);
  assert.equal(model.calls[0].init.signal.aborted, false);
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
  for (const call of calls) assert.equal(call.url, semantic.SUBQ_URL);
  // What was sent is the sample's own results in words: no contact, no address of a record or a portrait.
  // A result with more text than one option holds is asked about in several, so there can be more
  // options than results, and each of them still stands for a result the page holds.
  // The sample is asked in one question where it fits one, and otherwise in the parts `partsOf` deals
  // and one comparison after them. Either way every option `candidates` builds is sent, once.
  const built = semantic.candidates({ base: sample.base, name: sample.account.name, scopes: sample.searchScopes, entries: held });
  const parts = semantic.partsOf(built);
  const asked = calls.length;
  assert.equal(asked, parts.length === 1 ? 1 : parts.length + 1);
  const inOrder = (list: unknown[]) => list.map((item) => JSON.stringify(item)).sort();
  assert.deepEqual(inOrder(calls.slice(0, parts.length).map(criteriaOf)), inOrder(parts.map((part) => ({ ...part.options, none: noRecord }))));
  if (parts.length === 1) assert.deepEqual(criteriaOf(calls[0]), { ...built.options, none: noRecord });
  assert.ok(built.ids.length > 2 && built.ids.length < semantic.limits.options);
  assert.ok(new Set(built.ids).size <= held.length);
  for (const id of built.ids) assert.ok(held.some((entry) => entryId(entry) === id), id);
  assert.equal(ids[0], built.ids[0]);
  for (const call of calls) {
    const criteria = criteriaOf(call);
    // A comparison holds nothing a part did not: each of its options is one `candidates` built.
    for (const [name, text] of Object.entries(criteria)) assert.ok(name === 'none' ? text === noRecord : Object.values(built.options).includes(text), text);
    for (const text of Object.values(criteria)) assert.ok(text.length <= semantic.limits.optionChars, text);
    for (const text of Object.values(criteria)) assert.equal(holdsContact(text), false, text);
    assert.deepEqual(call.body.state, { account: sample.account.name, search: 'who would sign off on a purchase' });
    const sent = JSON.stringify(call.body);
    for (const entry of held) for (const address of [entry.href, entry.source, entry.photo]) if (address) assert.ok(!sent.includes(address), address);
  }

  // Any other address names no account here: another slug, a domain nothing is saved for, or no domain at all.
  for (const params of [{ account: 'someone-else' }, { domain: 'nobody.example' }, { domain: '%E0%A4%A' }, { domain: '../' + sample.account.slug }]) {
    const missing = await ask(params);
    assert.deepEqual([missing.status, await missing.json()], [404, { error: 'not_found' }], JSON.stringify(params));
  }
  assert.equal(calls.length, asked);
});
