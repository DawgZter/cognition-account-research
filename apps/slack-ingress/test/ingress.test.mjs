// The Slack ingress (lib/ingress.js, api/slack.js): what it takes from Slack, what it forwards and where,
// what the agent's route receives, and what Slack is told. The agent is a stand-in, either a function or a
// server on loopback, so nothing here reaches Slack, Vercel or the agent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { POST } from '../api/slack.js';
import { ACK_WITHIN_MS, EDITOR_VIEWS, VIEW_ACK_WITHIN_MS, handle, inScope, ingressConfig, upstreamTarget } from '../lib/ingress.js';

const SLACK = 'slack-signing-secret-for-tests';
const AGENT = 'agent-signing-secret-for-tests';
const BYPASS = 'bypass-secret-for-tests';
const env = {
  SLACK_SIGNING_SECRET: SLACK,
  SLACK_UPSTREAM_URL: 'https://agent.example/eve/v1/slack',
  SLACK_UPSTREAM_SIGNING_SECRET: AGENT,
  SLACK_UPSTREAM_BYPASS_SECRET: BYPASS,
  SLACK_ALLOWED_CHANNELS: 'C0B7C6ZP19A',
  SLACK_TEAM_ID: 'T0EXAMPLE',
  SLACK_APP_ID: 'A0EXAMPLE',
};
const config = ingressConfig(env);
const FORM = 'application/x-www-form-urlencoded';

// Slack's signature, worked out apart from the code under test.
const hmac = (secret, stamp, body) => 'v0=' + createHmac('sha256', secret).update(Buffer.concat([Buffer.from(`v0:${stamp}:`), Buffer.from(body)])).digest('hex');
const seconds = (ms = Date.now()) => String(Math.floor(ms / 1000));
// A request as Slack sends one. `signature` overrides the true one.
const fromSlack = (body, { secret = SLACK, stamp = seconds(), type = 'application/json', signature, headers = {} } = {}) =>
  new Request('https://ingress.example/api/slack', { method: 'POST', headers: { 'content-type': type, 'x-slack-request-timestamp': stamp, 'x-slack-signature': signature ?? hmac(secret, stamp, body), ...headers }, body });

const mention = (event = {}, envelope = {}) => ({ type: 'event_callback', team_id: 'T0EXAMPLE', api_app_id: 'A0EXAMPLE', event: { type: 'app_mention', user: 'U0REP0001', channel: 'C0B7C6ZP19A', text: '<@U0BOT0001> remote.com', ts: '1765250000.000100', ...event }, event_id: 'Ev0EXAMPLE', ...envelope });
const click = (payload = {}) => ({ type: 'block_actions', team: { id: 'T0EXAMPLE' }, api_app_id: 'A0EXAMPLE', user: { id: 'U0REP0001', name: 'a rep' }, channel: { id: 'C0B7C6ZP19A' }, container: { message_ts: '1765250001.000200' }, trigger_id: '123.456.abc', actions: [{ action_id: 'account_research', value: 'remote.com' }], ...payload });
// A submission of the agent's email editor, as Slack sends one: no conversation anywhere in it but what the
// agent opened the view with. `view` and `payload` override parts of each.
const submission = (view = {}, payload = {}) => ({
  type: 'view_submission',
  team: { id: 'T0EXAMPLE' },
  api_app_id: 'A0EXAMPLE',
  user: { id: 'U0REP0001', team_id: 'T0EXAMPLE' },
  trigger_id: '123.789.def',
  view: {
    id: 'V0EXAMPLE',
    type: 'modal',
    callback_id: 'outreach_editor',
    private_metadata: JSON.stringify({ o: 'a'.repeat(24), e: 'b'.repeat(16), c: 'C0B7C6ZP19A', t: 'c'.repeat(16) }),
    state: { values: { subject: { value: { type: 'plain_text_input', value: 'A subject' } }, body: { value: { type: 'plain_text_input', value: 'What the rep typed.' } } } },
    ...view,
  },
  ...payload,
});
const json = (value) => JSON.stringify(value);
// A click as Slack sends it: a form with one field, spaces as plus signs.
const form = (value) => 'payload=' + encodeURIComponent(JSON.stringify(value)).replace(/%20/g, '+');

// The agent's route. Each answer is a status, an error to throw, or a function that returns a response.
// The last answer is given to every later call.
function agent(...answers) {
  const calls = [];
  const http = async (url, init) => {
    calls.push({ url, init });
    const next = answers[Math.min(calls.length, answers.length) - 1];
    if (next instanceof Error) throw next;
    return typeof next === 'number' ? new Response('ok', { status: next }) : next();
  };
  return { calls, http };
}
function recorder() {
  const lines = [];
  const note = (line) => lines.push(String(line));
  return { lines, log: { info: note, warn: note, error: note } };
}
const quiet = () => ({ log: recorder().log, wait: async () => undefined });
// A request the agent has not answered yet. `answer` gives its response, `fail` makes it throw.
function held() {
  let answer, fail;
  const promise = new Promise((resolve, reject) => ((answer = resolve), (fail = reject)));
  return { promise, answer, fail };
}
// Slack's answer is due at once, and the delivery is kept running the way Vercel keeps it.
const late = (kept) => ({ due: async () => undefined, waitUntil: (promise) => kept.push(promise) });

test('the ingress posts to one pinned address and takes nothing half-configured', () => {
  assert.deepEqual(upstreamTarget(' https://agent.example/eve/v1/slack '), { href: 'https://agent.example/eve/v1/slack', loopback: false });
  assert.equal(upstreamTarget('http://127.0.0.1:4317/eve/v1/slack').loopback, true);
  for (const refused of ['', 'agent.example/eve/v1/slack', 'http://agent.example/eve/v1/slack', 'https://agent.example/', 'https://agent.example/eve/v1/research', 'https://agent.example/eve/v1/slack?x-vercel-protection-bypass=secret', 'https://user:pass@agent.example/eve/v1/slack', 'https://agent.example/eve/v1/slack#x'])
    assert.throws(() => upstreamTarget(refused), /SLACK_UPSTREAM_URL/, refused);

  assert.throws(() => ingressConfig({}), (error) => ['SLACK_SIGNING_SECRET', 'SLACK_UPSTREAM_SIGNING_SECRET', 'SLACK_UPSTREAM_URL', 'SLACK_ALLOWED_CHANNELS'].every((name) => error.message.includes(name)));
  for (const channels of ['*', 'polygraph-testing', '#polygraph-testing', 'C0B7C6ZP19A,*']) assert.throws(() => ingressConfig({ ...env, SLACK_ALLOWED_CHANNELS: channels }), /conversation ids/, channels);
  assert.deepEqual([...ingressConfig({ ...env, SLACK_ALLOWED_CHANNELS: 'c0b7c6zp19a, D0EXAMPLE1' }).channels], ['C0B7C6ZP19A', 'D0EXAMPLE1']);
  // The bypass is for the protected deployment. It is never sent to this machine.
  assert.equal(config.bypass, BYPASS);
  assert.equal(ingressConfig({ ...env, SLACK_UPSTREAM_URL: 'http://127.0.0.1:4317/eve/v1/slack' }).bypass, undefined);
});

test('an event reaches the agent as the bytes Slack sent, signed for the agent, and Slack gets the agent’s answer', async () => {
  // Spacing, an escape and a trailing newline that would not survive being parsed and written out again.
  const raw = Buffer.from('{ "type":"event_callback",\n  "api_app_id":"A0EXAMPLE","team_id":"T0EXAMPLE", "event":{"type":"app_mention","channel":"C0B7C6ZP19A","user":"U0REP0001","text":"<@U0BOT0001> caf\\u00e9.com — é","ts":"1765250000.000100"},"event_id":"Ev0EXAMPLE" }\n');
  const stamp = seconds(Date.now() - 3000);
  const upstream = agent(200);
  const response = await handle(fromSlack(raw, { stamp, headers: { 'x-slack-retry-num': '1', 'x-slack-retry-reason': 'http_error' } }), env, { ...quiet(), http: upstream.http });
  assert.deepEqual([response.status, await response.text()], [200, 'ok']);

  assert.equal(upstream.calls.length, 1);
  const [{ url, init }] = upstream.calls;
  assert.equal(url, 'https://agent.example/eve/v1/slack');
  assert.deepEqual([init.method, init.redirect], ['POST', 'manual']);
  assert.ok(Buffer.from(init.body).equals(raw), 'the body is the one Slack sent, byte for byte');
  // Slack's timestamp and retry headers as they came. The signature is the agent's secret over the same bytes.
  assert.deepEqual(init.headers, {
    'content-type': 'application/json',
    'x-slack-request-timestamp': stamp,
    'x-slack-signature': hmac(AGENT, stamp, raw),
    'x-slack-retry-num': '1',
    'x-slack-retry-reason': 'http_error',
    'x-vercel-protection-bypass': BYPASS,
  });

  // Where the agent verifies with Slack's own secret, what it receives is Slack's signature itself.
  const direct = agent(200);
  const request = fromSlack(raw, { stamp });
  const slackSigned = request.headers.get('x-slack-signature');
  await handle(request, { ...env, SLACK_UPSTREAM_SIGNING_SECRET: SLACK }, { ...quiet(), http: direct.http });
  assert.equal(direct.calls[0].init.headers['x-slack-signature'], slackSigned);
  assert.equal('x-slack-retry-num' in direct.calls[0].init.headers, false);
});

test('a request that is not Slack’s is refused before anything is forwarded', async () => {
  const body = json(mention());
  const stamp = seconds();
  const refused = {
    'no signature at all': new Request('https://ingress.example/api/slack', { method: 'POST', headers: { 'content-type': 'application/json' }, body }),
    'a malformed signature': fromSlack(body, { signature: 'v0=abc' }),
    'another secret': fromSlack(body, { secret: 'some-other-secret' }),
    // The agent's secret opens the agent's route, behind the protection. It does not open this one.
    'the agent’s secret': fromSlack(body, { secret: AGENT }),
    'a body changed after signing': fromSlack(json(mention({ text: '<@U0BOT0001> other.com' })), { stamp, signature: hmac(SLACK, stamp, body) }),
    'a timestamp changed after signing': fromSlack(body, { stamp, signature: hmac(SLACK, seconds(Date.now() - 60_000), body) }),
    'a signed request more than five minutes old': fromSlack(body, { stamp: seconds(Date.now() - 301_000) }),
    'a signed request from the future': fromSlack(body, { stamp: seconds(Date.now() + 301_000) }),
  };
  for (const [what, request] of Object.entries(refused)) {
    const upstream = agent(200);
    const response = await handle(request, env, { ...quiet(), http: upstream.http });
    assert.deepEqual([response.status, await response.text(), upstream.calls.length], [401, 'unauthorized', 0], what);
  }
  // A signed request four minutes old is still Slack's.
  const upstream = agent(200);
  assert.equal((await handle(fromSlack(body, { stamp: seconds(Date.now() - 240_000) }), env, { ...quiet(), http: upstream.http })).status, 200);
  assert.equal(upstream.calls.length, 1);
});

test('Slack’s handshake is answered by the agent itself, so a verified Request URL means the whole path works', async () => {
  const raw = json({ token: 'legacy', challenge: 'challenge-value', type: 'url_verification' });
  const upstream = agent(() => new Response('challenge-value', { headers: { 'content-type': 'text/plain' } }));
  const response = await handle(fromSlack(raw), env, { ...quiet(), http: upstream.http });
  assert.deepEqual([response.status, response.headers.get('content-type'), await response.text()], [200, 'text/plain', 'challenge-value']);
  assert.equal(Buffer.from(upstream.calls[0].init.body).toString(), raw);

  // A wrong agent secret, a wrong bypass or a wrong address fails the handshake where it is seen.
  for (const status of [401, 403, 404, 307]) {
    const { lines, log } = recorder();
    const refused = await handle(fromSlack(raw), env, { ...quiet(), log, http: agent(status).http });
    assert.deepEqual([refused.status, refused.headers.get('x-slack-no-retry')], [502, '1'], String(status));
    assert.match(lines.join('\n'), new RegExp(`NOT DELIVERED url_verification: HTTP ${status}, after 1 attempt\\..*SLACK_UPSTREAM_SIGNING_SECRET`));
  }

  // An agent that is slow to wake does not fail it: the challenge is already verified as Slack's.
  const kept = [];
  const slow = held();
  const answered = await handle(fromSlack(raw), env, { ...quiet(), http: agent(() => slow.promise).http, ...late(kept) });
  assert.deepEqual([answered.status, await answered.text(), kept.length], [200, 'challenge-value', 1]);
  slow.answer(new Response('challenge-value'));
  assert.equal((await kept[0]).ok, true);
});

test('only people’s mentions, messages and clicks in the allowed conversations are forwarded', async () => {
  assert.deepEqual(inScope(false, mention(), config), { forward: true, kind: 'app_mention', channel: 'C0B7C6ZP19A', ts: '1765250000.000100' });
  assert.equal(inScope(false, mention({ type: 'message', thread_ts: '1765250000.000100', ts: '1765250009.000100' }), config).forward, true);
  assert.deepEqual(inScope(true, click(), config), { forward: true, kind: 'click account_research', channel: 'C0B7C6ZP19A', ts: '1765250001.000200' });
  // Without the optional pins, the conversation is still held.
  const unpinned = ingressConfig({ ...env, SLACK_TEAM_ID: '', SLACK_APP_ID: '' });
  assert.equal(inScope(false, mention({}, { api_app_id: 'A0OTHERAPP', team_id: 'T0OTHER' }), unpinned).forward, true);
  assert.equal(inScope(false, mention({ channel: 'C0SOMEWHERE' }), unpinned).forward, false);

  // Everything else is Slack's, so it is answered, and it goes no further.
  const dropped = [
    [json(mention({ channel: 'C0SOMEWHERE' })), 'application/json', 'another conversation'],
    [json(mention({}, { api_app_id: 'A0OTHERAPP' })), 'application/json', 'another app'],
    [json(mention({}, { team_id: 'T0OTHER' })), 'application/json', 'another workspace'],
    [json(mention({ type: 'reaction_added' })), 'application/json', 'an event the agent does not answer'],
    // The agent's own card, and each update to it, comes back as a message.
    [json(mention({ type: 'message', bot_id: 'B0BOT' })), 'application/json', 'written by an app'],
    [json(mention({ type: 'message', subtype: 'message_changed', message: { bot_id: 'B0BOT', ts: '1765250001.000200' } })), 'application/json', 'written by an app'],
    [json({ type: 'app_rate_limited', team_id: 'T0EXAMPLE', api_app_id: 'A0EXAMPLE' }), 'application/json', 'not an event'],
    [form(click({ channel: { id: 'C0SOMEWHERE' } })), FORM, 'another conversation'],
    [form(click({ team: { id: 'T0OTHER' } })), FORM, 'another workspace'],
    // A modal that is not the app's email editor, and an interaction that is neither a click nor a submission.
    [form(click({ type: 'view_submission' })), FORM, 'not the app’s editor'],
    [form(submission({ callback_id: 'eve_input_freeform_submit' })), FORM, 'not the app’s editor'],
    [form(submission({ private_metadata: 'not json' })), FORM, 'not the app’s editor'],
    [form(submission({ private_metadata: JSON.stringify({ o: 'a'.repeat(24), e: 'b'.repeat(16), c: 'C0SOMEWHERE' }) })), FORM, 'another conversation'],
    [form(submission({ private_metadata: JSON.stringify({ o: 'a'.repeat(24), e: 'b'.repeat(16) }) })), FORM, 'another conversation'],
    [form(submission({}, { team: { id: 'T0OTHER' } })), FORM, 'another workspace'],
    [form(submission({}, { api_app_id: 'A0OTHERAPP' })), FORM, 'another app'],
    [form(click({ type: 'view_closed' })), FORM, 'not a button click'],
    ['command=%2Fresearch&team_id=T0EXAMPLE&channel_id=C0B7C6ZP19A', FORM, 'no payload'],
    ['not json', 'application/json', 'no payload'],
  ];
  for (const [body, type, reason] of dropped) {
    const upstream = agent(200);
    const { lines, log } = recorder();
    const response = await handle(fromSlack(body, { type }), env, { ...quiet(), log, http: upstream.http });
    assert.deepEqual([response.status, upstream.calls.length, lines], [200, 0, ['dropped: ' + reason]], reason);
  }
});

test('CHANNELS forwards from every channel on each way in, and from no direct message that is not named', async () => {
  const every = ingressConfig({ ...env, SLACK_ALLOWED_CHANNELS: 'channels D0EXAMPLE1' });
  assert.deepEqual([every.everyChannel, [...every.channels]], [true, ['D0EXAMPLE1']]);
  // It is opted into. A list of ids is still those conversations and no other.
  assert.equal(config.everyChannel, false);
  assert.equal(inScope(false, mention({ channel: 'C0TESTING2' }), config).forward, false);
  // Beside the word, the list still takes ids only.
  for (const channels of ['CHANNELS *', 'CHANNELS, #polygraph-testing', 'CHANNELS all']) assert.throws(() => ingressConfig({ ...env, SLACK_ALLOWED_CHANNELS: channels }), /conversation ids/, channels);

  const editor = (c, view = {}, payload = {}) => submission({ private_metadata: JSON.stringify({ o: 'a'.repeat(24), e: 'b'.repeat(16), c, t: 'c'.repeat(16) }), ...view }, payload);
  // Each way a conversation is named: a mention, a message, a click by its channel or by its container
  // alone, and the conversation an editor was opened from.
  const ways = (id) => [
    ['a mention', false, mention({ channel: id })],
    ['a message', false, mention({ type: 'message', channel: id, channel_type: typeof id === 'string' && id.startsWith('G') ? 'group' : undefined })],
    ['a click', true, click({ channel: { id } })],
    ['a click by its container', true, click({ channel: undefined, container: { channel_id: id, message_ts: '1765250001.000200' } })],
    ['an editor', true, editor(id)],
  ];
  // A public channel, a private one, and the direct message that is named.
  for (const id of ['C0TESTING2', 'G0PRIVATE1', 'c0testing2', 'D0EXAMPLE1']) for (const [what, isForm, payload] of ways(id)) assert.equal(inScope(isForm, payload, every).forward, true, `${what} in ${id}`);
  // A direct message that is not named, an id that is no channel's, a channel's name, and no id at all.
  for (const id of ['D0SOMEONE1', 'U0REP0001', 'T0EXAMPLE', 'C0', '#testing2', 'polygraph-testing', '*', '', undefined, null, 7])
    for (const [what, isForm, payload] of ways(id)) assert.deepEqual(inScope(isForm, payload, every), { forward: false, reason: 'another conversation' }, `${what} in ${id}`);

  // Everything else is held as it was: the pins, who wrote it, which event and which view.
  const held = [
    [false, mention({ channel: 'C0TESTING2' }, { team_id: 'T0OTHER' }), 'another workspace'],
    [false, mention({ channel: 'C0TESTING2' }, { api_app_id: 'A0OTHERAPP' }), 'another app'],
    [true, click({ channel: { id: 'C0TESTING2' }, team: { id: 'T0OTHER' } }), 'another workspace'],
    [true, click({ channel: { id: 'C0TESTING2' }, api_app_id: 'A0OTHERAPP' }), 'another app'],
    [true, editor('C0TESTING2', {}, { team: { id: 'T0OTHER' } }), 'another workspace'],
    [true, editor('C0TESTING2', {}, { api_app_id: 'A0OTHERAPP' }), 'another app'],
    [false, mention({ type: 'message', channel: 'C0TESTING2', bot_id: 'B0BOT' }), 'written by an app'],
    [false, mention({ type: 'reaction_added', channel: 'C0TESTING2' }), 'an event the agent does not answer'],
    [true, editor('C0TESTING2', { callback_id: 'eve_input_freeform_submit' }), 'not the app’s editor'],
    [true, click({ type: 'view_closed', channel: { id: 'C0TESTING2' } }), 'not a button click'],
  ];
  for (const [isForm, payload, reason] of held) assert.deepEqual(inScope(isForm, payload, every), { forward: false, reason }, reason);

  // Through the route: a signed mention in a channel no list names reaches the agent as Slack sent it.
  const everywhere = { ...env, SLACK_ALLOWED_CHANNELS: 'CHANNELS' };
  const body = json(mention({ channel: 'C0TESTING2' }));
  const upstream = agent(200);
  const { lines, log } = recorder();
  const response = await handle(fromSlack(body), everywhere, { ...quiet(), log, http: upstream.http });
  assert.deepEqual([response.status, upstream.calls.length, lines], [200, 1, ['forwarded app_mention C0TESTING2 1765250000.000100 → 200']]);
  assert.ok(Buffer.from(upstream.calls[0].init.body).equals(Buffer.from(body)), 'the body is the one Slack sent, byte for byte');
  // The same request without Slack's signature is refused, and a direct message is answered and dropped.
  const unsigned = agent(200);
  const refused = await handle(fromSlack(body, { secret: 'some-other-secret' }), everywhere, { ...quiet(), http: unsigned.http });
  assert.deepEqual([refused.status, unsigned.calls.length], [401, 0]);
  const direct = agent(200);
  const said = recorder();
  const dropped = await handle(fromSlack(json(mention({ type: 'message', channel: 'D0SOMEONE1', channel_type: 'im' }))), everywhere, { ...quiet(), log: said.log, http: direct.http });
  assert.deepEqual([dropped.status, direct.calls.length, said.lines], [200, 0, ['dropped: another conversation']]);
});

test('a submission of the email editor is forwarded as Slack sent it, and Slack gets the agent’s answer to it', async () => {
  // Both of the editor's views, held to the conversation the editor was opened from.
  assert.deepEqual([...EDITOR_VIEWS], ['outreach_editor', 'outreach_editor_save']);
  assert.deepEqual(inScope(true, submission(), config), { forward: true, kind: 'view outreach_editor', channel: 'C0B7C6ZP19A', ts: '', view: true });
  assert.equal(inScope(true, submission({ callback_id: 'outreach_editor_save' }), config).kind, 'view outreach_editor_save');
  // A submission is a form. The same payload as JSON is no event, and is not forwarded.
  assert.equal(inScope(false, submission(), config).forward, false);

  // The agent answers with what Slack is to do with the editor: here, the reason under a field. Slack is
  // given that answer byte for byte, as JSON, and the agent received the bytes Slack sent.
  const raw = Buffer.from(form(submission()));
  const stamp = seconds();
  const errors = '{"response_action":"errors","errors":{"body":"The email is 131 words. The limit here is 120."}}';
  const upstream = agent(() => new Response(errors, { headers: { 'content-type': 'application/json' } }));
  const { lines, log } = recorder();
  const response = await handle(fromSlack(raw, { type: FORM, stamp }), env, { ...quiet(), log, http: upstream.http });
  assert.deepEqual([response.status, response.headers.get('content-type'), await response.text()], [200, 'application/json', errors]);
  assert.ok(Buffer.from(upstream.calls[0].init.body).equals(raw), 'the body is the one Slack sent, byte for byte');
  assert.deepEqual([upstream.calls[0].init.headers['content-type'], upstream.calls[0].init.headers['x-slack-signature']], [FORM, hmac(AGENT, stamp, raw)]);
  // The log names the view and the conversation, and nothing that was typed.
  assert.deepEqual(lines, ['forwarded view outreach_editor C0B7C6ZP19A → 200']);
  assert.doesNotMatch(lines.join('\n'), /What the rep typed|A subject/);

  // An answer with no body closes the editor, and is passed on as that.
  const closing = await handle(fromSlack(raw, { type: FORM, stamp }), env, { ...quiet(), http: agent(() => new Response(null, { status: 200 })).http });
  assert.deepEqual([closing.status, await closing.text()], [200, '']);

  // Slack acts on this answer, so it is waited for longer than a click's: a click is answered for at
  // 1.5 seconds, and a submission at 2.4.
  assert.deepEqual([ACK_WITHIN_MS, VIEW_ACK_WITHIN_MS], [1500, 2400]);
  for (const [body, wait] of [[form(click()), ACK_WITHIN_MS], [form(submission()), VIEW_ACK_WITHIN_MS]]) {
    const waits = [];
    await handle(fromSlack(body, { type: FORM }), env, { ...quiet(), http: agent(200).http, due: async (ms) => void waits.push(ms) });
    assert.ok(waits.length === 1 && waits[0] <= wait && waits[0] > wait - 500, `${wait}: ${waits}`);
  }
  // An agent that still has not answered does not make Slack wait. The editor closes, the submission is
  // seen through after the response, and nothing is sent twice.
  const kept = [];
  const slow = held();
  const late = agent(() => slow.promise);
  const closed = await handle(fromSlack(raw, { type: FORM, stamp }), env, { ...quiet(), http: late.http, due: async () => undefined, waitUntil: (promise) => kept.push(promise) });
  assert.deepEqual([closed.status, await closed.text(), late.calls.length, kept.length], [200, '', 1, 1]);
  slow.answer(new Response(errors, { headers: { 'content-type': 'application/json' } }));
  assert.deepEqual([(await kept[0]).ok, late.calls.length], [true, 1]);
  // An agent that is down is said to Slack as a failure, which leaves the editor open on what was typed.
  const down = await handle(fromSlack(raw, { type: FORM, stamp }), env, { ...quiet(), http: agent(503).http });
  assert.equal(down.status, 503);
});

test('Slack is told what happened to a delivery whenever that is known in time', async () => {
  const body = json(mention());
  // A connection that failed, or a 5xx, did not get through, so it is tried again at once.
  const flaky = agent(502, Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }), 200);
  const { lines, log } = recorder();
  const delivered = await handle(fromSlack(body), env, { ...quiet(), log, http: flaky.http });
  assert.deepEqual([delivered.status, flaky.calls.length, lines], [200, 3, ['forwarded app_mention C0B7C6ZP19A 1765250000.000100 → 200 (attempt 3)']]);

  // An agent that stays down is said to Slack as a failure, with no bar on retries: Slack sends the event again.
  const down = agent(503);
  const failed = await handle(fromSlack(body), env, { ...quiet(), http: down.http });
  assert.deepEqual([failed.status, failed.headers.get('x-slack-no-retry'), down.calls.length], [503, null, 3]);

  // A refusal would be refused again, so it is sent once and Slack is told not to repeat it.
  const refusing = agent(401, 200);
  const refused = await handle(fromSlack(body), env, { ...quiet(), http: refusing.http });
  assert.deepEqual([refused.status, refused.headers.get('x-slack-no-retry'), refusing.calls.length], [502, '1', 1]);

  // A retry is made only if it starts before Slack's answer is due. Here each attempt takes 600 ms: the
  // second ends at 1450 ms, and a third would start a second later.
  let clock = Date.now();
  const slowlyDown = agent(503);
  const outOfTime = await handle(fromSlack(body, { stamp: seconds(clock) }), env, {
    ...quiet(),
    now: () => clock,
    wait: async (ms) => void (clock += ms),
    http: (url, init) => ((clock += 600), slowlyDown.http(url, init)),
  });
  assert.deepEqual([outOfTime.status, outOfTime.headers.get('x-slack-no-retry'), slowlyDown.calls.length], [503, null, 2]);
});

test('a slow agent never makes Slack wait: Slack is answered, and the delivery is seen through afterwards', async () => {
  const pressed = form(click());

  // In flight when the answer is due: Slack gets its 200 with an empty body, and nothing is sent twice.
  const kept = [];
  const first = held();
  const upstream = agent(() => first.promise);
  const { lines, log } = recorder();
  const response = await handle(fromSlack(pressed, { type: FORM }), env, { ...quiet(), log, http: upstream.http, ...late(kept) });
  assert.deepEqual([response.status, await response.text(), upstream.calls.length, kept.length, lines], [200, '', 1, 1, []]);
  first.answer(new Response('', { status: 200 }));
  assert.deepEqual([(await kept[0]).ok, upstream.calls.length, lines], [true, 1, ['forwarded click account_research C0B7C6ZP19A 1765250001.000200 → 200']]);

  // Once Slack has been answered it will not send the event again, so a failure after that is retried
  // here however late it is.
  let clock = Date.now();
  const timed = { now: () => clock, wait: async (ms) => void (clock += ms) };
  const again = held();
  const recovering = agent(() => again.promise, 200);
  const keptAgain = [];
  const body = json(mention());
  assert.equal((await handle(fromSlack(body, { stamp: seconds(clock) }), env, { ...quiet(), ...timed, http: recovering.http, ...late(keptAgain) })).status, 200);
  clock += 5000;
  again.answer(new Response('', { status: 502 }));
  const recovered = await keptAgain[0];
  assert.deepEqual([recovered.ok, recovered.attempts, recovering.calls.length], [true, 2, 2]);

  // If it never gets through, the log says so, and that Slack will not resend.
  const lost = held();
  const dead = agent(() => lost.promise, 503);
  const keptLost = [];
  const record = recorder();
  await handle(fromSlack(body), env, { ...quiet(), log: record.log, http: dead.http, ...late(keptLost) });
  lost.answer(new Response('', { status: 503 }));
  assert.deepEqual([(await keptLost[0]).ok, dead.calls.length], [false, 3]);
  assert.deepEqual(record.lines, ['NOT DELIVERED app_mention C0B7C6ZP19A 1765250000.000100: HTTP 503, after 3 attempts. Slack had already been answered, so it will not send this again.']);

  // No answer in time may still have arrived, so no second copy is sent.
  const silent = held();
  const unanswered = agent(() => silent.promise, 200);
  const keptSilent = [];
  await handle(fromSlack(body), env, { ...quiet(), http: unanswered.http, ...late(keptSilent) });
  silent.fail(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }));
  const unknown = await keptSilent[0];
  assert.deepEqual([unknown.ok, unknown.unknown, unanswered.calls.length], [false, true, 1]);

  // Where nothing can keep the delivery running after the response, the answer waits for it.
  const waited = await handle(fromSlack(body), env, { ...quiet(), due: async () => undefined, http: agent(() => sleep(20).then(() => new Response('late answer'))).http });
  assert.deepEqual([waited.status, await waited.text()], [200, 'late answer']);
});

test('through the deployed entry point and a real connection: the same bytes arrive, and a slow agent is not waited for', async (t) => {
  const received = [];
  let hold = 0;
  let answers = 0;
  const server = createServer(async (req, res) => {
    const parts = [];
    for await (const part of req) parts.push(part);
    received.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(parts) });
    if (hold) await sleep(hold);
    answers++;
    res.writeHead(200, { 'content-type': 'text/plain', connection: 'close' }).end('ok');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  // The function's own settings, and the place Vercel puts a request's waitUntil.
  const local = { ...env, SLACK_UPSTREAM_URL: `http://127.0.0.1:${server.address().port}/eve/v1/slack` };
  const before = Object.fromEntries(Object.keys(local).map((name) => [name, process.env[name]]));
  Object.assign(process.env, local);
  const contextKey = Symbol.for('@vercel/request-context');
  const context = globalThis[contextKey];
  const kept = [];
  globalThis[contextKey] = { get: () => ({ waitUntil: (promise) => kept.push(promise) }) };
  const lines = [];
  for (const level of ['info', 'warn', 'error']) t.mock.method(console, level, (line) => lines.push(String(line)));
  t.after(() => {
    server.closeAllConnections();
    server.close();
    for (const [name, value] of Object.entries(before)) value === undefined ? delete process.env[name] : (process.env[name] = value);
    context === undefined ? delete globalThis[contextKey] : (globalThis[contextKey] = context);
  });

  // A click, as the form Slack posts.
  const raw = Buffer.from(form(click()));
  const stamp = seconds();
  const response = await POST(fromSlack(raw, { type: FORM, stamp }));
  assert.deepEqual([response.status, await response.text(), kept.length], [200, 'ok', 0]);
  assert.equal(received.length, 1);
  const [arrived] = received;
  assert.deepEqual([arrived.method, arrived.url], ['POST', '/eve/v1/slack']);
  assert.ok(arrived.body.equals(raw), 'the body is the one Slack sent, byte for byte');
  assert.deepEqual([arrived.headers['content-type'], arrived.headers['x-slack-request-timestamp'], arrived.headers['x-slack-signature']], [FORM, stamp, hmac(AGENT, stamp, raw)]);
  assert.equal('x-vercel-protection-bypass' in arrived.headers, false);

  // The agent takes longer than Slack will wait. Slack has its answer first, and the one request that
  // was sent is seen through after it.
  hold = ACK_WITHIN_MS + 400;
  const mentioned = await POST(fromSlack(json(mention())));
  assert.deepEqual([mentioned.status, await mentioned.text(), answers, kept.length], [200, '', 1, 1]);
  assert.equal((await kept[0]).ok, true);
  assert.deepEqual([answers, received.length], [2, 2]);
  assert.deepEqual(lines, ['forwarded click account_research C0B7C6ZP19A 1765250001.000200 → 200', 'forwarded app_mention C0B7C6ZP19A 1765250000.000100 → 200']);
});

test('no secret reaches a log line or an answer', async () => {
  const { lines, log } = recorder();
  const answers = [];
  const run = async (request, settings, http) => {
    const response = await handle(request, settings, { wait: async () => undefined, log, http });
    answers.push(response.status + ' ' + JSON.stringify([...response.headers]) + ' ' + (await response.text()));
  };
  const body = json(mention());
  await run(fromSlack(body, { secret: 'some-other-secret' }), env, agent(200).http);
  await run(fromSlack(body), env, agent(401).http);
  await run(fromSlack(body), env, agent(new TypeError(`fetch failed for https://agent.example/eve/v1/slack?x-vercel-protection-bypass=${BYPASS} with xoxb-1234-abcdef`)).http);
  await run(fromSlack(body), { ...env, SLACK_UPSTREAM_URL: 'https://agent.example/eve/v1/slack?token=very-secret', SLACK_ALLOWED_CHANNELS: '' }, agent(200).http);
  assert.deepEqual(answers.map((answer) => answer.slice(0, 3)), ['401', '502', '503', '503']);

  const said = [...lines, ...answers].join('\n');
  for (const secret of [SLACK, AGENT, BYPASS, 'very-secret', 'xoxb-1234-abcdef', 'agent.example']) assert.equal(said.includes(secret), false, secret);
  // What it does say names the settings to look at.
  assert.match(said, /Refused a request with a signature that does not verify\./);
  assert.match(said, /NOT DELIVERED app_mention C0B7C6ZP19A 1765250000\.000100: fetch failed for \[address\] with \[token\], after 3 attempts\./);
  assert.match(said, /not configured, so it takes nothing:\nSLACK_UPSTREAM_URL must carry no sign-in, query or fragment.*\nSLACK_ALLOWED_CHANNELS is not set/);
});

test('production channel mode preserves explicit DMs and distinguishes group messages from group DMs', () => {
  const config = ingressConfig({ ...env, SLACK_ALLOWED_CHANNELS: 'D0REP0001', SLACK_CHANNEL_MODE: 'CHANNELS' });
  const hears = (id, type) => inScope(false, mention({ type: 'message', channel: id, channel_type: type }), config).forward;
  assert.equal(hears('C0CQRB0UQJJ', 'channel'), true);
  assert.equal(hears('G0PRIVATE', 'group'), true);
  assert.equal(hears('G0MPIM123', 'mpim'), false);
  assert.equal(hears('G0MPIM123', undefined), false);
  assert.equal(hears('D0REP0001', 'im'), true);
  assert.equal(hears('D0OTHER01', 'im'), false);
  assert.equal(inScope(true, click({ channel: { id: 'G0MPIM123', name: 'mpdm-group' } }), config).forward, false);
});
