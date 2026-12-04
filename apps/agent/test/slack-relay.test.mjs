// The Socket Mode relay's rules (lib/slack-relay.mjs): where it may post, what it forwards, how a request
// is signed, and how a missed mention is rebuilt. No socket is opened and nothing leaves the process.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { forward, mentionEvent, redact, relayConfig, relayTarget, relayable, replayable, signedRequest } from '../lib/slack-relay.mjs';

const env = { SLACK_SIGNING_SECRET: 'signing-secret-for-tests', SLACK_RELAY_TARGET: 'https://agent.example/eve/v1/slack', SLACK_ALLOWED_CHANNELS: 'C0B7C6ZP19A', SLACK_TEAM_ID: 'T0EXAMPLE', SLACK_APP_ID: 'A0EXAMPLE', VERCEL_AUTOMATION_BYPASS_SECRET: 'bypass-for-tests' };
const config = relayConfig(env);
const mention = (event = {}, envelope = {}) => ({ type: 'event_callback', team_id: 'T0EXAMPLE', api_app_id: 'A0EXAMPLE', event: { type: 'app_mention', user: 'U0REP0001', channel: 'C0B7C6ZP19A', text: '<@U0BOT0001> remote.com', ts: '1765250000.000100', ...event }, ...envelope });
const click = (payload = {}) => ({ type: 'block_actions', team: { id: 'T0EXAMPLE' }, api_app_id: 'A0EXAMPLE', channel: { id: 'C0B7C6ZP19A' }, container: { message_ts: '1765250001.000200' }, actions: [{ action_id: 'account_research', value: 'remote.com' }], ...payload });

test('the relay posts to one pinned address: the Eve Slack route over https, or on this machine', () => {
  assert.deepEqual(relayTarget('https://agent.example/eve/v1/slack'), { href: 'https://agent.example/eve/v1/slack', host: 'agent.example', loopback: false });
  assert.deepEqual(relayTarget(' http://127.0.0.1:4317/eve/v1/slack '), { href: 'http://127.0.0.1:4317/eve/v1/slack', host: '127.0.0.1:4317', loopback: true });
  assert.equal(relayTarget('http://localhost:4317/eve/v1/slack').loopback, true);
  for (const refused of ['', 'agent.example/eve/v1/slack', 'http://agent.example/eve/v1/slack', 'https://agent.example/', 'https://agent.example/eve/v1/research', 'https://agent.example/eve/v1/slack?x-vercel-protection-bypass=secret', 'https://user:pass@agent.example/eve/v1/slack', 'https://agent.example/eve/v1/slack#x', 'ftp://127.0.0.1/eve/v1/slack'])
    assert.throws(() => relayTarget(refused), /SLACK_RELAY_TARGET/, refused);

  // Half-configured, it does not start, and what it says names settings and never a value.
  assert.throws(() => relayConfig({}), (error) => ['SLACK_SIGNING_SECRET', 'SLACK_RELAY_TARGET', 'SLACK_ALLOWED_CHANNELS'].every((name) => error.message.includes(name)));
  for (const channels of ['*', 'polygraph-testing', '#polygraph-testing', 'C0B7C6ZP19A,*']) assert.throws(() => relayConfig({ ...env, SLACK_ALLOWED_CHANNELS: channels }), /conversation ids/, channels);
  assert.throws(() => relayConfig({ ...env, SLACK_RELAY_TARGET: 'https://agent.example/eve/v1/slack?token=very-secret' }), (error) => !error.message.includes('very-secret'));
  assert.deepEqual([...relayConfig({ ...env, SLACK_ALLOWED_CHANNELS: 'c0b7c6zp19a, D0EXAMPLE1' }).channels], ['C0B7C6ZP19A', 'D0EXAMPLE1']);
  // The protection bypass is for a deployment. It is never sent to this machine.
  assert.equal(config.bypass, 'bypass-for-tests');
  assert.equal(relayConfig({ ...env, SLACK_RELAY_TARGET: 'http://127.0.0.1:4317/eve/v1/slack' }).bypass, undefined);
});

test('only people’s mentions, messages and clicks in the allowed conversations are forwarded', () => {
  assert.deepEqual(relayable('events_api', mention(), config), { forward: true, form: false, kind: 'app_mention', channel: 'C0B7C6ZP19A', ts: '1765250000.000100' });
  assert.equal(relayable('events_api', mention({ type: 'message', thread_ts: '1765250000.000100', ts: '1765250009.000100' }), config).forward, true);
  assert.deepEqual(relayable('interactive', click(), config), { forward: true, form: true, kind: 'click account_research', channel: 'C0B7C6ZP19A', ts: '1765250001.000200' });

  const dropped = [
    ['events_api', mention({ channel: 'C0SOMEWHERE' }), 'another conversation'],
    ['events_api', mention({}, { api_app_id: 'A0OTHERAPP' }), 'another app'],
    ['events_api', mention({}, { team_id: 'T0OTHER' }), 'another workspace'],
    ['events_api', mention({ type: 'reaction_added' }), 'an event the agent does not answer'],
    // The agent's own card, and each update to it, comes back as a message.
    ['events_api', mention({ type: 'message', bot_id: 'B0BOT' }), 'written by an app'],
    ['events_api', mention({ type: 'message', subtype: 'message_changed', message: { bot_id: 'B0BOT', ts: '1765250001.000200' } }), 'written by an app'],
    ['events_api', { type: 'url_verification', challenge: 'x', team_id: 'T0EXAMPLE', api_app_id: 'A0EXAMPLE' }, 'not an event'],
    ['interactive', click({ channel: { id: 'C0SOMEWHERE' } }), 'another conversation'],
    ['interactive', click({ type: 'view_submission' }), 'not a button click'],
    ['slash_commands', { command: '/research', team_id: 'T0EXAMPLE', api_app_id: 'A0EXAMPLE', channel_id: 'C0B7C6ZP19A' }, 'not forwarded'],
    ['events_api', null, 'no payload'],
  ];
  for (const [type, payload, reason] of dropped) assert.deepEqual(relayable(type, payload, config), { forward: false, reason }, reason);
  // Without the optional pins, the conversation is still held.
  const unpinned = relayConfig({ ...env, SLACK_TEAM_ID: '', SLACK_APP_ID: '' });
  assert.equal(relayable('events_api', mention({}, { api_app_id: 'A0OTHERAPP', team_id: 'T0OTHER' }), unpinned).forward, true);
  assert.equal(relayable('events_api', mention({ channel: 'C0SOMEWHERE' }), unpinned).forward, false);
});

test('a forwarded request is the one Slack would send, signed with the app’s secret and sent nowhere else', async () => {
  const verify = ({ init }) => 'v0=' + createHmac('sha256', env.SLACK_SIGNING_SECRET).update(`v0:${init.headers['x-slack-request-timestamp']}:${init.body}`).digest('hex');
  const now = Date.parse('2026-12-10T00:00:00Z');
  const event = signedRequest(config, mention(), false, now);
  assert.equal(event.url, 'https://agent.example/eve/v1/slack');
  assert.deepEqual([event.init.method, event.init.redirect, event.init.headers['content-type'], event.init.headers['x-slack-request-timestamp']], ['POST', 'error', 'application/json', String(now / 1000)]);
  assert.deepEqual(JSON.parse(event.init.body), mention());
  assert.equal(event.init.headers['x-slack-signature'], verify(event));
  assert.equal(event.init.headers['x-vercel-protection-bypass'], 'bypass-for-tests');
  // A click goes as Slack sends one: a form with the payload as JSON.
  const pressed = signedRequest(config, click(), true, now);
  assert.equal(pressed.init.headers['content-type'], 'application/x-www-form-urlencoded');
  assert.deepEqual(JSON.parse(new URLSearchParams(pressed.init.body).get('payload')), click());
  assert.equal(pressed.init.headers['x-slack-signature'], verify(pressed));
  assert.equal('x-vercel-protection-bypass' in signedRequest(relayConfig({ ...env, SLACK_RELAY_TARGET: 'http://127.0.0.1:4317/eve/v1/slack' }), mention()).init.headers, false);

  // What comes back decides whether it is sent again.
  const answers = (...statuses) => {
    const sent = [];
    const http = async (url, init) => {
      sent.push({ url, signature: init.headers['x-slack-signature'], redirect: init.redirect });
      const next = statuses[sent.length - 1];
      if (next instanceof Error) throw next;
      return new Response('', { status: next });
    };
    return { sent, deps: { http, wait: async () => undefined } };
  };
  const first = answers(200);
  assert.deepEqual(await forward(config, mention(), false, first.deps), { ok: true, status: 200, attempts: 1 });
  assert.deepEqual(first.sent.map((request) => [request.url, request.redirect]), [['https://agent.example/eve/v1/slack', 'error']]);
  // A server error or a failed connection did not get through, so it is tried again.
  const flaky = answers(502, Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }), 200);
  assert.deepEqual(await forward(config, mention(), false, flaky.deps), { ok: true, status: 200, attempts: 3 });
  const down = answers(503, 503, 503);
  assert.deepEqual(await forward(config, mention(), false, down.deps), { ok: false, error: 'HTTP 503', attempts: 3 });
  // A refusal would be refused again: a wrong signing secret, or the deployment's protection page.
  const refused = answers(401, 200);
  assert.deepEqual(await forward(config, mention(), false, refused.deps), { ok: false, error: 'HTTP 401', attempts: 1 });
  assert.equal(refused.sent.length, 1);
  // No answer in time may still have arrived, so no second copy is sent.
  const silent = answers(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }), 200);
  const unknown = await forward(config, mention(), false, silent.deps);
  assert.deepEqual([unknown.ok, unknown.attempts, silent.sent.length], [false, 1, 1]);
  assert.match(unknown.error, /may or may not have arrived/);

  // Nothing that looks like a credential survives into a log line.
  assert.equal(redact('invalid token xoxb-12345-abcdef and xapp-1-A0-999-zzz at wss://wss-primary.slack.com/link/?ticket=abc'), 'invalid token [token] and [token] at [socket address]');
});

test('a missed mention is rebuilt as itself: the same message, the same timestamp, one event however often it is replayed', () => {
  const message = { type: 'message', user: 'U0REP0001', text: '<@U0BOT0001> <http://remote.com|remote.com>', ts: '1765250000.000100' };
  assert.equal(replayable(message, 'U0BOT0001'), null);
  const event = mentionEvent({ teamId: 'T0EXAMPLE', appId: 'A0EXAMPLE', botUserId: 'U0BOT0001', channel: 'C0B7C6ZP19A', message });
  assert.deepEqual(event, {
    type: 'event_callback',
    team_id: 'T0EXAMPLE',
    api_app_id: 'A0EXAMPLE',
    event: { type: 'app_mention', user: 'U0REP0001', text: '<@U0BOT0001> <http://remote.com|remote.com>', ts: '1765250000.000100', channel: 'C0B7C6ZP19A', event_ts: '1765250000.000100', team: 'T0EXAMPLE' },
    event_id: 'EvREPLAY1765250000000100',
    event_time: 1765250000,
    authorizations: [{ team_id: 'T0EXAMPLE', user_id: 'U0BOT0001', is_bot: true }],
  });
  assert.deepEqual(mentionEvent({ teamId: 'T0EXAMPLE', appId: 'A0EXAMPLE', botUserId: 'U0BOT0001', channel: 'C0B7C6ZP19A', message }), event);
  // It goes through the same scope as anything off the socket.
  assert.equal(relayable('events_api', event, config).forward, true);
  assert.equal(relayable('events_api', mentionEvent({ teamId: 'T0EXAMPLE', appId: 'A0EXAMPLE', botUserId: 'U0BOT0001', channel: 'C0SOMEWHERE', message }), config).forward, false);
  // A reply in a thread keeps its thread.
  assert.equal(mentionEvent({ teamId: 'T0EXAMPLE', botUserId: 'U0BOT0001', channel: 'C0B7C6ZP19A', message: { ...message, ts: '1765250009.000100', thread_ts: '1765250000.000100' } }).event.thread_ts, '1765250000.000100');

  // Only a person's message that mentions the app can be replayed as a mention.
  assert.match(replayable(undefined, 'U0BOT0001'), /No message was found/);
  assert.match(replayable({ ...message, text: 'remote.com' }, 'U0BOT0001'), /does not mention the app/);
  assert.match(replayable({ ...message, bot_id: 'B0BOT' }, 'U0BOT0001'), /not written by a person/);
  assert.match(replayable({ ...message, subtype: 'channel_join' }, 'U0BOT0001'), /not written by a person/);
  assert.match(replayable({ ...message, user: undefined }, 'U0BOT0001'), /author/);
  assert.match(replayable({ ...message, ts: '1765250000' }, 'U0BOT0001'), /not a Slack message ts/);
  assert.match(replayable({ ...message, thread_ts: 'yesterday' }, 'U0BOT0001'), /thread timestamp/);
});
