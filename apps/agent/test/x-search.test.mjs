// X Search against a stand-in. Nothing here reaches xAI or X: the API is a replaced fetch answering with
// invented accounts and posts, and the key is made up.
import test from 'node:test';
import assert from 'node:assert/strict';

const { lookupOf, postRef, postTime, searchWindow, searchXPosts, xHandle, xSearchSettings, xSearchStatus, X_SEARCH_SOURCE } = await import('../lib/x-search.ts');
// Retries pause for a millisecond here instead of a second.
xSearchSettings.baseMs = 1;

// A made-up key, built so it is not a literal anywhere.
const KEY = ['xai', 'value', 'for', 'this', 'test'].join('-');
const NOW = new Date('2026-12-08T15:00:00Z');
const WINDOW = { from: '2026-09-08', to: '2026-12-09' };
// A post id that carries the given time, as X's ids do. `n` tells two posts in the same millisecond apart.
const idAt = (iso, n = 0) => (((BigInt(Date.parse(iso)) - 1288834974657n) << 22n) + BigInt(n)).toString();
const lead = (handle, id, postedOn, passage, more = {}) => ({ handle, post_url: `https://x.com/${handle}/status/${id}`, posted_on: postedOn, is_reply: false, passage, reading: 'What the model makes of it.', ...more });

// What xAI's Responses API sends back: the steps the model took, then its message, the posts it cites and
// a count of the searches it ran. `usage: null` is an answer that carries no count, and `calls` are
// further steps listed before the message.
const SEARCHED = { num_server_side_tools_used: 3, server_side_tool_usage_details: { x_search_calls: 3 } };
const IDLE = { num_server_side_tools_used: 0, server_side_tool_usage_details: { x_search_calls: 0 } };
const reply = (leads, { citations = [], annotations = [], text, usage = SEARCHED, calls = [] } = {}) => () =>
  Response.json({
    id: 'resp_test',
    status: 'completed',
    error: null,
    output: [
      { type: 'reasoning', summary: [] },
      ...calls,
      { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: text ?? JSON.stringify({ leads }), annotations }] },
    ],
    citations,
    ...(usage ? { usage } : {}),
  });
const refusal = (status, body, headers) => () => Response.json(body, { status, headers });

// One search against the given answers, in order. The last answer repeats.
function harness(...answers) {
  const calls = [];
  const slept = [];
  const fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url: String(url), init, body });
    return answers[Math.min(calls.length, answers.length) - 1](body, init);
  };
  const run = (input = {}, options = {}) =>
    searchXPosts({ handles: ['acme'], query: 'moving off the monolith', ...input }, { env: { XAI_API_KEY: KEY }, now: NOW, fetch, sleep: async (ms) => void slept.push(ms), ...options });
  return { calls, slept, run };
}

test('the window is three calendar months back, through the end of today', () => {
  assert.deepEqual(searchWindow(NOW), WINDOW);
  // The year turns, and a day the earlier month does not have becomes its last day.
  assert.deepEqual(searchWindow(new Date('2026-02-10T00:00:00Z')), { from: '2025-11-10', to: '2026-02-11' });
  assert.deepEqual(searchWindow(new Date('2026-05-31T23:59:59Z')), { from: '2026-02-28', to: '2026-06-01' });
  assert.deepEqual(searchWindow(new Date('2028-05-30T12:00:00Z')), { from: '2028-02-29', to: '2028-05-31' });
});

test('a handle, a link to a post and the time in a post id are read strictly', () => {
  assert.deepEqual(['@Acme', 'acme_eng', ' https://x.com/jane_doe ', 'https://twitter.com/Jane/with_replies?s=20'].map(xHandle), ['Acme', 'acme_eng', 'jane_doe', 'Jane']);
  for (const value of ['', '   ', 'not a handle!', 'a_name_longer_than_fifteen', 'https://example.com/acme', null, 42]) assert.equal(xHandle(value), undefined);

  assert.deepEqual(postRef('https://x.com/acme/status/123'), { id: '123', handle: 'acme' });
  assert.deepEqual(postRef('https://twitter.com/ibm/status/9?s=20'), { id: '9', handle: 'ibm' });
  // The form xAI cites posts in names no author.
  assert.deepEqual(postRef('https://x.com/i/status/456'), { id: '456', handle: undefined });
  assert.deepEqual(postRef('https://mobile.x.com/i/web/status/456'), { id: '456', handle: undefined });
  for (const value of ['https://x.com/acme', 'https://example.com/acme/status/123', 'https://x.com.evil.example/acme/status/123', 'acme/status/123', undefined]) assert.equal(postRef(value), undefined);

  assert.equal(postTime(idAt('2026-11-20T10:00:00.123Z', 7)), Date.parse('2026-11-20T10:00:00.123Z'));
  // The worked example in Wikipedia's article on Snowflake IDs: 367597485448 ms after X's epoch.
  assert.equal(new Date(postTime('1541815603606036480')).toISOString(), '2022-06-28T16:07:40.105Z');
});

test('one request carries the handles, the window and the key in a header only', async () => {
  const { calls, run } = harness(reply([]));
  const result = await run({ handles: ['@Acme', 'https://x.com/jane_doe', 'acme', 'not a handle!'], query: '  moving off the monolith  ', limit: 5 });
  assert.equal(calls.length, 1);
  const [{ url, init, body }] = calls;
  assert.equal(url, 'https://api.x.ai/v1/responses');
  assert.deepEqual([init.method, init.redirect, init.headers.authorization], ['POST', 'manual', 'Bearer ' + KEY]);
  assert.ok(!init.body.includes(KEY));
  assert.equal(body.model, 'grok-4.7');
  assert.equal(body.store, false);
  // The default model is asked for low reasoning effort and two rounds of searching at most. At its own
  // default effort the same search ran past the time a request is given.
  assert.deepEqual([body.reasoning, body.max_turns], [{ effort: 'low' }, 2]);
  assert.deepEqual(Object.keys(body), ['model', 'reasoning', 'max_turns', 'store', 'input', 'tools', 'text']);
  // Handles go without @, once each. The first day is searched, and so is today: the end is tomorrow.
  assert.deepEqual(body.tools, [{ type: 'x_search', allowed_x_handles: ['Acme', 'jane_doe'], from_date: '2026-09-08', to_date: '2026-12-09' }]);
  assert.deepEqual(body.input.map((message) => message.role), ['system', 'user']);
  assert.match(body.input[0].content, /copied word for word/);
  assert.match(body.input[1].content, /Accounts: @Acme, @jane_doe\n/);
  assert.match(body.input[1].content, /Looking for: moving off the monolith\nReturn at most 5 posts\./);
  assert.equal(body.text.format.type, 'json_schema');
  assert.deepEqual(body.text.format.schema.properties.leads.items.required, ['handle', 'post_url', 'posted_on', 'is_reply', 'passage', 'reading']);
  // What was asked is on the result, whatever came back.
  const { provider, model, query, handles, ignoredHandles, window, searchedAt, requests } = result;
  assert.deepEqual({ provider, model, query, handles, ignoredHandles, window, searchedAt, requests }, { provider: X_SEARCH_SOURCE, model: 'grok-4.7', query: 'moving off the monolith', handles: ['Acme', 'jane_doe'], ignoredHandles: ['not a handle!'], window: WINDOW, searchedAt: NOW.toISOString(), requests: 1 });

  // Another model can be named for the server, and the result says which one ran.
  const other = harness(reply([]));
  assert.equal((await other.run({}, { env: { XAI_API_KEY: KEY, X_SEARCH_MODEL: 'grok-4.6' } })).model, 'grok-4.6');
  assert.equal(other.calls[0].body.model, 'grok-4.6');
  // A named model keeps the limit on rounds and is sent no effort, which not every model accepts.
  assert.deepEqual([other.calls[0].body.reasoning, other.calls[0].body.max_turns], [undefined, 2]);
});

test('a post is a source only with a verified author, a cited link, a date in the window and a passage', async () => {
  const [a, b, c] = [idAt('2026-11-20T10:00:00Z'), idAt('2026-10-02T23:30:00Z'), idAt('2026-09-08T00:00:00Z')];
  const old = idAt('2026-08-01T12:00:00Z');
  const ahead = idAt('2026-12-09T00:00:00Z');
  const drifted = idAt('2026-11-10T12:00:00Z');
  const fine = idAt('2026-11-05T12:00:00Z');
  const leads = [
    // Cited in xAI's list, with its citation mark written into the passage.
    lead('acme', a, '2026-11-20', `We are moving every service off the monolith\nthis quarter. [[1]](https://x.com/i/status/${a})`, { reading: 'Acme says it is breaking up its monolith. [[1]](https://x.com/i/status/' + a + ')' }),
    // Cited in the text only, linked in the form that names no author, dated the next day by a time zone.
    { ...lead('@Jane_Doe', b, '2026-10-03', 'Hiring two platform engineers to own the migration.', { is_reply: true }), post_url: `https://x.com/i/status/${b}` },
    // Everything in order, but xAI cited no such post. The first instant of the window is inside it.
    lead('acme', c, '2026-09-08', 'Our deploys take forty minutes and we are done with it.'),
    lead('rival', fine, '2026-11-05', 'A post by somebody the search was not asked about.'),
    { ...lead('acme', fine, '2026-11-05', 'A thread post under another author’s link.'), post_url: `https://x.com/jane_doe/status/${fine}` },
    // The model's date is inside the window. The post's own id is not.
    lead('acme', old, '2026-11-01', 'An old post pulled in from a thread.'),
    lead('acme', ahead, '2026-12-09', 'The first instant after the window.'),
    lead('acme', '12345', '2026-11-01', 'A post id that was made up.'),
    lead('acme', drifted, '2026-11-25', 'Words from one post beside a link to another.'),
    lead('acme', fine, 'last week', 'A post with no day given.'),
    lead('acme', fine, '2026-11-05', '   '),
    { ...lead('acme', fine, '2026-11-05', 'A post linked somewhere that is not X.'), post_url: 'https://example.com/acme/status/' + fine },
    lead('acme', a, '2026-11-20', 'The first post again.'),
    'not a post at all',
  ];
  const { run } = harness(reply(leads, { citations: [`https://x.com/i/status/${a}`, 'https://example.com/elsewhere'], annotations: [{ type: 'url_citation', url: `https://twitter.com/jane_doe/status/${b}`, start_index: 0, end_index: 4 }] }));
  const result = await run({ handles: ['Acme', 'jane_doe'] });

  assert.equal(result.status, 'found');
  assert.deepEqual(result.sources, [
    {
      // The handle as the caller verified it, a permalink built from it, and the time from the post id.
      handle: 'Acme',
      url: `https://x.com/Acme/status/${a}`,
      postId: a,
      postedAt: '2026-11-20T10:00:00.000Z',
      kind: 'post',
      passage: 'We are moving every service off the monolith this quarter.',
      reading: 'Acme says it is breaking up its monolith.',
      link: 'cited',
    },
    { handle: 'jane_doe', url: `https://x.com/jane_doe/status/${b}`, postId: b, postedAt: '2026-10-02T23:30:00.000Z', kind: 'reply', passage: 'Hiring two platform engineers to own the migration.', reading: 'What the model makes of it.', link: 'cited' },
  ]);
  // A link only the model wrote is kept apart and is never among the sources.
  assert.deepEqual(result.selfReported.map((post) => [post.postId, post.link, post.postedAt]), [[c, 'self_reported', '2026-09-08T00:00:00.000Z']]);
  assert.deepEqual(result.rejected, { other_author: 1, handle_mismatch: 1, outside_window: 3, date_mismatch: 1, no_date: 1, no_passage: 1, no_permalink: 2, repeated: 1 });
  assert.deepEqual(result.failed, []);
});

test('an overlong passage is cut and marked as cut', async () => {
  const id = idAt('2026-11-20T10:00:00Z');
  const { run } = harness(reply([lead('acme', id, '2026-11-20', 'word '.repeat(200))], { citations: [`https://x.com/acme/status/${id}`] }));
  const [{ passage }] = (await run()).sources;
  assert.equal(passage.length <= 400 && passage.endsWith('…'), true);
});

test('nothing found is said plainly, and prose around the answer is never kept', async () => {
  const empty = await harness(reply([])).run();
  assert.equal(empty.status, 'no_hits');
  assert.deepEqual([empty.selfReported, empty.rejected, 'sources' in empty], [[], {}, false]);
  assert.equal(empty.detail, 'X Search returned no post by @acme, written on or after 2026-09-08 and before 2026-12-09, that bears on this.');

  // A summary the model wrote around an empty list has no post behind it. None of it comes back.
  const summary = 'Acme is plainly re-platforming and “hiring fast”, per its recent posts.';
  const prose = await harness(reply([], { text: summary + '\n```json\n{"leads": []}\n```', citations: [`https://x.com/i/status/${idAt('2026-11-20T10:00:00Z')}`] })).run();
  assert.equal(prose.status, 'no_hits');
  assert.ok(!JSON.stringify(prose).includes('re-platforming'));

  // Posts were named, and none could be kept: still no hits, with what was left out and why.
  const [id, uncited] = [idAt('2026-11-20T10:00:00Z'), idAt('2026-11-21T10:00:00Z')];
  const none = await harness(reply([lead('rival', id, '2026-11-20', 'Somebody else.'), lead('acme', uncited, '2026-11-21', 'Named by the model alone.')], { citations: [`https://x.com/i/status/${id}`] })).run();
  assert.equal(none.status, 'no_hits');
  assert.deepEqual(none.rejected, { other_author: 1 });
  assert.deepEqual(none.selfReported.map((post) => post.postId), [uncited]);
  assert.match(none.detail, /left out: 1 by an account that was not asked about\. 1 more has a link xAI did not cite, so it is not kept as a source\.$/);
});

test('“no hits” is said only of an answer that searched: one written without a search is an error', async () => {
  // The answer counts its searches and the count is zero. It is asked once more, and then it is an error.
  const idle = harness(reply([], { usage: IDLE }));
  const unsearched = await idle.run();
  assert.deepEqual([unsearched.status, unsearched.code, idle.calls.length], ['error', 'no_lookup', 2]);
  assert.equal(unsearched.detail, 'xAI answered without searching X, so its answer says nothing about what these accounts posted, after 2 attempts.');
  // Asked again, it searches, and that answer is the result.
  const second = harness(reply([], { usage: IDLE }), reply([]));
  const retried = await second.run();
  assert.deepEqual([retried.status, retried.lookup, second.calls.length], ['no_hits', 'confirmed', 2]);
  assert.doesNotMatch(retried.detail, /whether a search ran/);

  // Any one of these shows a search ran: a count of X searches, a count of tools, a search listed among
  // the answer's steps, or a cited post, which only a search returns.
  const cited = `https://x.com/i/status/${idAt('2026-11-20T10:00:00Z')}`;
  for (const proof of [
    { usage: { server_side_tool_usage_details: { x_search_calls: 1 } } },
    { usage: { num_server_side_tools_used: 2 } },
    { usage: null, calls: [{ type: 'custom_tool_call', name: 'x_semantic_search', status: 'completed' }] },
    { usage: null, calls: [{ type: 'x_search_call', status: 'completed' }] },
    { usage: IDLE, citations: [cited] },
  ]) {
    const shown = harness(reply([], proof));
    assert.deepEqual([(await shown.run()).lookup, shown.calls.length], ['confirmed', 1], JSON.stringify(proof));
  }

  // An answer with no count at all completed like any other. It is not refused and not asked twice: it is
  // “no hits” that says a search could not be confirmed behind it.
  const silent = harness(reply([], { usage: null }));
  const unknown = await silent.run();
  assert.deepEqual([unknown.status, unknown.lookup, silent.calls.length], ['no_hits', 'unknown', 1]);
  assert.match(unknown.detail, /xAI’s answer did not say whether a search ran behind it\.$/);
  // It names whose answer that was, and does not say that X Search returned anything. An answer that
  // showed its search names nobody.
  assert.deepEqual([unknown.unconfirmed, retried.unconfirmed], [['acme'], []]);
  assert.match(unknown.detail, /^xAI answered with no post by @acme, /);
  assert.match(retried.detail, /^X Search returned no post by @acme, /);
  // Of two requests, only the one whose answer showed no search is named.
  const mixed = harness((request, init) => reply([], request.tools[0].allowed_x_handles[0] === 'acme' ? {} : { usage: null })(request, init));
  const half = await mixed.run({ handles: ['acme', 'beta'], perRequest: 1 });
  assert.deepEqual([half.status, half.lookup, half.unconfirmed, mixed.calls.length], ['no_hits', 'unknown', ['beta'], 2]);
  assert.match(half.detail, /^xAI answered with no post by @acme, @beta, .* For @beta, xAI’s answer did not say whether a search ran behind it\.$/);
  // A cited post is found whatever the answer counts, and says so.
  const id = idAt('2026-11-20T10:00:00Z');
  const found = await harness(reply([lead('acme', id, '2026-11-20', 'We are moving off the monolith.')], { usage: null, citations: [cited] })).run();
  assert.deepEqual([found.status, found.lookup, found.unconfirmed, found.sources.length], ['found', 'confirmed', [], 1]);

  assert.deepEqual([lookupOf({ usage: IDLE, output: [] }), lookupOf({ usage: { input_tokens: 10 }, output: [{ type: 'message', name: 'x_search' }, { type: 'web_search_call' }] }), lookupOf(null)], ['not_run', 'unknown', 'unknown']);
});

test('an answer is read message by message, and one with no list says what it held and which posts it cited', async () => {
  const id = idAt('2026-11-20T10:00:00Z');
  const list = JSON.stringify({ leads: [lead('acme', id, '2026-11-20', 'We are moving off the monolith.')] });
  const message = (text) => ({ type: 'message', role: 'assistant', content: [{ type: 'output_text', text, annotations: [] }] });
  const step = { type: 'custom_tool_call', name: 'x_keyword_search', status: 'completed' };
  const answer = (output, citations = [`https://x.com/i/status/${id}`]) => () => Response.json({ status: 'completed', error: null, output, citations, usage: SEARCHED });

  // A note written before the searches, or an empty list before the real one, does not hide the list.
  for (const output of [[message('I will look for posts about {the monolith}.'), step, message(list)], [message('{"leads": []}'), step, message(list)], [message(list), message('That is everything I found.')]]) {
    const asked = harness(answer(output));
    const result = await asked.run();
    assert.deepEqual([result.status, result.sources.map((post) => post.postId), asked.calls.length], ['found', [id], 1]);
  }
  // The search is told to stay short and to answer, and to leave reposts out.
  const sent = harness(answer([message(list)]));
  await sent.run();
  assert.match(sent.calls[0].body.input[0].content, /Keep the search short\..*An answer that arrives is worth more than a longer search\./s);
  assert.match(sent.calls[0].body.input[0].content, /A repost of someone else's post is not theirs\./);

  // Searches and no message at all. The failure says what came back, and the posts xAI cited that fall
  // inside the window are kept apart for a caller that can ask X whose they are.
  const old = idAt('2026-08-01T12:00:00Z');
  const empty = await harness(answer([{ type: 'reasoning', summary: [] }, step, step], [`https://x.com/i/status/${id}`, `https://x.com/i/status/${old}`, 'https://example.com/elsewhere'])).run();
  assert.deepEqual([empty.status, empty.code, empty.retrieved], ['error', 'bad_response', [id]]);
  assert.equal(empty.detail, 'xAI answered without the list of posts this search asks for, so nothing was taken from its answer. It held 0 messages with 0 characters of text, after 2 search steps, and xAI marked it “completed”.');
  // A list that stops part way through is said to be that. None of its words are repeated.
  const cut = await harness(answer([step, message('{"leads": [{"handle": "acme", "passage": "A secret plan to mov')])).run();
  assert.deepEqual([cut.status, cut.code], ['error', 'bad_response']);
  assert.match(cut.detail, /It held 1 message with \d+ characters of text, which does not read as a complete list, after 1 search step, /);
  assert.ok(!cut.detail.includes('secret plan'));

  // Each request stands alone. One that fails leaves what the other found, and is named with its reason.
  const other = idAt('2026-11-22T10:00:00Z');
  const split = harness((request, init) => (request.tools[0].allowed_x_handles[0] === 'acme' ? answer([message(list)]) : answer([step], [`https://x.com/i/status/${other}`]))(request, init));
  const partial = await split.run({ handles: ['acme', 'beta'], perRequest: 1 });
  assert.deepEqual(split.calls.map((call) => call.body.tools[0].allowed_x_handles), [['acme'], ['beta']]);
  assert.deepEqual([partial.status, partial.requests, partial.sources.length, partial.failed.map((one) => [one.handles, one.code]), partial.retrieved, typeof partial.seconds], ['found', 2, 1, [[['beta'], 'bad_response']], [other], 'number']);
  // When every request fails, each reason is said once, and nothing is called “the rest”.
  const both = await harness((request, init) => (request.tools[0].allowed_x_handles[0] === 'acme' ? refusal(400, { error: 'Bad request' }) : answer([step], []))(request, init)).run({ handles: ['acme', 'beta'], perRequest: 1 });
  assert.deepEqual([both.status, both.code, both.retrieved], ['error', 'http_400', []]);
  assert.match(both.detail, /^The search of @acme, @beta did not complete\. xAI’s X Search request returned 400: Bad request\. xAI answered without the list of posts/);
});

test('a server with no key, or a call with nothing to search, makes no request', async () => {
  assert.deepEqual(xSearchStatus({}), { ready: false, via: 'XAI_API_KEY is not set' });
  assert.equal(xSearchStatus({ XAI_API_KEY: KEY }).ready, true);
  assert.ok(!JSON.stringify(xSearchStatus({ XAI_API_KEY: KEY })).includes(KEY));

  const { calls, run } = harness(reply([]));
  for (const env of [{}, { XAI_API_KEY: '  ' }, { AI_GATEWAY_API_KEY: 'gateway', VERCEL: '1' }]) {
    const result = await run({}, { env });
    assert.deepEqual([result.status, result.code], ['unavailable', 'not_configured']);
    assert.match(result.detail, /XAI_API_KEY is not set/);
  }
  const noHandles = await run({ handles: ['not a handle!', ''] });
  assert.deepEqual([noHandles.status, noHandles.code, noHandles.handles, noHandles.ignoredHandles], ['error', 'no_handles', [], ['not a handle!', '']]);
  assert.deepEqual([(await run({ handles: undefined })).code, (await run({ query: '   ' })).code, (await run({ query: undefined })).code], ['no_handles', 'no_query', 'no_query']);
  assert.equal(calls.length, 0);
});

test('a failure is an error and never “no hits”: refused, malformed, unfinished, redirected', async () => {
  const refused = harness(refusal(401, { code: 'unauthenticated', error: `Incorrect API key provided: ${KEY}.` }));
  const denied = await refused.run();
  assert.deepEqual([denied.status, denied.code, refused.calls.length], ['error', 'not_permitted', 1]);
  assert.match(denied.detail, /refused this server’s key \(401: Incorrect API key provided: \[redacted\]\)\. Check XAI_API_KEY\.$/);
  assert.ok(!JSON.stringify(denied).includes(KEY));

  // What xAI says about a request it will not take is passed on, and the request is not sent twice.
  const malformed = harness(refusal(400, { error: { message: 'Model grok-0 does not exist.' } }));
  const bad = await malformed.run();
  assert.deepEqual([bad.status, bad.code, bad.detail, malformed.calls.length], ['error', 'http_400', 'xAI’s X Search request returned 400: Model grok-0 does not exist.', 1]);

  const moved = await harness(() => new Response(null, { status: 302, headers: { location: 'https://elsewhere.example/v1/responses' } })).run();
  assert.deepEqual([moved.status, moved.code], ['error', 'redirected']);

  // An answer with no list in it is not an empty list.
  for (const answer of [reply([], { text: 'I could not find anything relevant.' }), reply([], { text: '{"posts": []}' }), reply([], { text: '{"leads": "none"}' }), () => Response.json({ status: 'completed', output: [] }), () => new Response('not json')]) {
    const result = await harness(answer).run();
    assert.deepEqual([result.status, result.code], ['error', 'bad_response']);
  }
  const cutShort = await harness(() => Response.json({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: [] })).run();
  assert.deepEqual([cutShort.status, cutShort.code, cutShort.detail], ['error', 'incomplete', 'xAI did not finish this search (max_output_tokens).']);
});

test('a failing answer is asked again, a refusal and a timeout are not', async () => {
  const id = idAt('2026-11-20T10:00:00Z');
  const found = reply([lead('acme', id, '2026-11-20', 'We are moving off the monolith.')], { citations: [`https://x.com/i/status/${id}`] });

  // Told to wait two seconds, it waits two seconds and the second answer is the result.
  const busy = harness(refusal(429, { error: 'Too many requests' }, { 'retry-after': '2' }), found);
  assert.equal((await busy.run()).status, 'found');
  assert.deepEqual([busy.calls.length, busy.slept], [2, [2000]]);

  const limited = harness(refusal(429, { error: 'Too many requests' }));
  const stillBusy = await limited.run();
  assert.deepEqual([stillBusy.status, stillBusy.code, limited.calls.length], ['error', 'rate_limited', 2]);
  assert.equal(stillBusy.detail, 'xAI’s X Search request returned 429: Too many requests, after 2 attempts.');

  const down = harness(refusal(503, { error: 'Service unavailable' }));
  assert.deepEqual([(await down.run()).code, down.calls.length, down.slept], ['provider_error', 2, [1]]);

  const offline = harness(() => {
    throw new TypeError(`fetch failed for ${KEY}`);
  });
  const unreachable = await offline.run();
  assert.deepEqual([unreachable.status, unreachable.code, offline.calls.length], ['error', 'unreachable', 2]);
  assert.equal(unreachable.detail, 'xAI could not be reached: fetch failed for [redacted], after 2 attempts.');

  // A search that outlasts the time allowed is stopped and not started over.
  const hang = (body, init) =>
    new Promise((resolve, reject) => {
      // The timer holds the process open while the request waits to be stopped.
      const hold = setTimeout(resolve, 5000);
      init.signal.addEventListener('abort', () => (clearTimeout(hold), reject(init.signal.reason)));
    });
  const slow = harness(hang);
  xSearchSettings.timeoutMs = 20;
  try {
    const late = await slow.run();
    assert.deepEqual([late.status, late.code, slow.calls.length], ['error', 'timeout', 1]);
  } finally {
    xSearchSettings.timeoutMs = 120_000;
  }

  // The caller stopping the run is not xAI failing. It is thrown, and nothing is asked again.
  const stopped = harness((body, init) => {
    init.signal.throwIfAborted();
    return found();
  });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(stopped.run({}, { signal: controller.signal }), { name: 'AbortError' });
  assert.equal(stopped.calls.length, 1);
});

test('more than ten handles are searched ten at a time, and a request answers only for its own', async () => {
  const handles = Array.from({ length: 12 }, (_, index) => 'person_' + index);
  const [first, second, crossed] = [idAt('2026-11-20T10:00:00Z'), idAt('2026-11-21T10:00:00Z'), idAt('2026-11-22T10:00:00Z')];
  const cite = (...ids) => ({ citations: ids.map((id) => `https://x.com/i/status/${id}`) });
  const byGroup = (firstTen, lastTwo) => (body, init) => (body.tools[0].allowed_x_handles.includes('person_0') ? firstTen : lastTwo)(body, init);

  const both = harness(
    byGroup(
      reply([lead('person_3', first, '2026-11-20', 'From the first ten.')], cite(first)),
      // The second request searched person_10 and person_11 only. A post by person_4 did not come from its search.
      reply([lead('person_11', second, '2026-11-21', 'From the last two.'), lead('person_4', crossed, '2026-11-22', 'From an account this request did not search.'), lead('person_3', first, '2026-11-20', 'Named by both.')], cite(first, second, crossed)),
    ),
  );
  const all = await both.run({ handles });
  assert.deepEqual(both.calls.map((call) => call.body.tools[0].allowed_x_handles), [handles.slice(0, 10), handles.slice(10)]);
  assert.deepEqual([all.status, all.requests, all.sources.map((post) => post.handle), all.rejected, all.failed], ['found', 2, ['person_3', 'person_11'], { other_author: 2 }, []]);

  // One request fails. What the other found is kept, and the handles left unsearched are named.
  const down = refusal(500, { error: 'Internal error' });
  const partial = await harness(byGroup(reply([lead('person_3', first, '2026-11-20', 'From the first ten.')], cite(first)), down)).run({ handles });
  assert.deepEqual([partial.status, partial.sources.length], ['found', 1]);
  assert.deepEqual(partial.failed, [{ handles: ['person_10', 'person_11'], code: 'provider_error', detail: 'xAI’s X Search request returned 500: Internal error, after 2 attempts.' }]);

  // The same failure beside an empty answer is not “no hits”: two of the accounts were never searched.
  const unknown = await harness(byGroup(reply([]), down)).run({ handles });
  assert.deepEqual([unknown.status, unknown.code], ['error', 'provider_error']);
  assert.match(unknown.detail, /^The search of @person_10, @person_11 did not complete, and the rest returned no post\. xAI’s X Search request returned 500/);
});

test('a caller can name the requests itself, so two kinds of account are never searched together', async () => {
  // Each group is a request of its own. A handle is searched once, in the first group that names it,
  // and a group larger than a request allows is split.
  const grouped = harness(reply([]));
  const result = await grouped.run({ handles: ['ignored'], groups: [['@Ada', 'grace', 'not a handle!'], ['ada', 'acme'], []], perRequest: 2 });
  assert.deepEqual(grouped.calls.map((call) => call.body.tools[0].allowed_x_handles), [['Ada', 'grace'], ['acme']]);
  assert.deepEqual([result.status, result.requests, result.handles, result.ignoredHandles], ['no_hits', 2, ['Ada', 'grace', 'acme'], ['not a handle!']]);
  const split = harness(reply([]));
  await split.run({ groups: [['a1', 'a2', 'a3'], ['b1']], perRequest: 2 });
  assert.deepEqual(split.calls.map((call) => call.body.tools[0].allowed_x_handles), [['a1', 'a2'], ['a3'], ['b1']]);
});

test('a survey names no topic: the search is told to read what the accounts wrote about their own work', async () => {
  const id = idAt('2026-11-20T10:00:00Z');
  const { calls, run } = harness(reply([lead('acme', id, '2026-11-20', 'We are halfway through moving the queue workers.')], { citations: [`https://x.com/i/status/${id}`] }));
  const result = await run({ query: undefined, survey: true, limit: 8 });
  // A post it returns is held to the same checks as any other, and the result says it was a survey.
  assert.deepEqual([result.status, result.survey, result.query, result.sources.map((post) => post.postId)], ['found', true, '', [id]]);
  const [{ body }] = calls;
  // Its instructions say there is no topic, and how to read without one. The rules for a post are the same.
  assert.match(body.input[0].content, /there is no topic to search for/);
  assert.match(body.input[0].content, /search for each account's own posts without a topic/);
  assert.match(body.input[0].content, /copied word for word/);
  assert.match(body.input[0].content, /A repost of someone else's post is not theirs\./);
  assert.doesNotMatch(body.input[0].content, /what the researcher is looking for/);
  assert.equal(body.input[1].content, 'Accounts: @acme\nWindow: posts written on or after 2026-09-08 and before 2026-12-09 (UTC)\nLooking for: what each account wrote about its own work. No topic is given.\nReturn at most 8 posts.');
  // The request is otherwise the one a question makes: the same handles, window and rounds of searching.
  assert.deepEqual([body.max_turns, body.tools], [2, [{ type: 'x_search', allowed_x_handles: ['acme'], from_date: '2026-09-08', to_date: '2026-12-09' }]]);

  // A question given beside it is not sent, and “nothing” is said of their own work, not of a question.
  const beside = harness(reply([]));
  const none = await beside.run({ survey: true });
  assert.ok(!beside.calls[0].body.input[1].content.includes('monolith'));
  assert.deepEqual([none.status, none.query, none.detail], ['no_hits', '', 'X Search returned no post by @acme, written on or after 2026-09-08 and before 2026-12-09, about their own work.']);
  // A question is still asked the way it was, and still needs its words.
  const question = harness(reply([]));
  const asked = await question.run();
  assert.match(question.calls[0].body.input[0].content, /what the researcher is looking for/);
  assert.doesNotMatch(question.calls[0].body.input[0].content, /there is no topic to search for/);
  assert.deepEqual(['survey' in asked, (await harness(reply([])).run({ query: undefined })).code], [false, 'no_query']);
});
