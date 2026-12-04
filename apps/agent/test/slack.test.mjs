// Account research in Slack, through Eve on loopback: a signed mention with a domain, the card it posts,
// a signed click on the card, the research run that click starts, and the card following the saved record
// until the run has closed. Slack's Web API is a local stand-in that records what it is sent, Deepline is
// the stub CLI, and research is the scripted pass, so nothing here reaches Slack, a provider or a model.
// The agent is copied to a temporary directory first, so this never collides with a running `eve dev`.
// test/slack-account.test.mjs covers the same operations, and their retries, without a server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, symlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import { createHmac, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const app = fileURLToPath(new URL('..', import.meta.url));
const listen = async (server) => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
};
const elements = (message) => (message.blocks ?? []).filter((block) => block.type === 'actions').flatMap((block) => block.elements ?? []);
const actionIds = (message) => elements(message).map((element) => element.action_id);
const hasPlan = (message) => (message.blocks ?? []).some((block) => block.type === 'plan');

test('a mention with a domain becomes one card, and Research on it runs the account page’s own run to the end', { timeout: 240000 }, async (t) => {
  const team = 'T0EXAMPLE', user = 'U0EXAMPLE', bot = 'U0LABBOT', channel = 'C0POLYGRAPH';
  const secret = randomUUID();
  const root = (Date.now() / 1000).toFixed(6);

  // Slack's Web API. Every call is recorded with the ts it was answered with.
  const requests = [];
  let posted = 0;
  const mock = createServer(async (req, res) => {
    let raw = '';
    for await (const part of req) raw += part;
    const body = raw.startsWith('{') ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw));
    if (typeof body.blocks === 'string') body.blocks = JSON.parse(body.blocks);
    const method = req.url.split('/').at(-1).split('?')[0];
    const ts = method === 'chat.postMessage' || method === 'chat.postEphemeral' ? (Number(root) + 100 + ++posted).toFixed(6) : (body.ts ?? root);
    requests.push({ method, ...body, answered: ts });
    res.setHeader('content-type', 'application/json');
    res.end(
      JSON.stringify({
        ok: true, ts, message_ts: ts, channel, team_id: team, user_id: bot, bot_id: 'B0LABBOT', messages: [], members: [bot, user],
        ...(method === 'conversations.info' ? { channel: { id: channel, is_channel: true, is_im: false, is_private: false } } : {}),
        ...(method === 'users.info' ? { user: { id: user, name: 'rep', is_bot: false, team_id: team } } : {}),
      }),
    );
  });
  const slackPort = await listen(mock);
  t.after(() => mock.close());

  // The agent, in a copy of its own, with its own account store.
  const copy = mkdtempSync(join(tmpdir(), 'slack-agent-'));
  // Everything the agent is built from: its modules, and the documents its tools embed as text (knowledge).
  for (const entry of ['agent', 'lib', 'knowledge', 'plays', 'test', 'package.json', 'tsconfig.json']) cpSync(join(app, entry), join(copy, entry), { recursive: true });
  symlinkSync(join(app, 'node_modules'), join(copy, 'node_modules'));
  const store = join(copy, 'accounts');
  const probe = createServer();
  const port = await listen(probe);
  await new Promise((done) => probe.close(done));
  const server = spawn('./node_modules/.bin/eve', ['dev', '--no-ui', '--no-default-extensions', '--host', '127.0.0.1', '--port', String(port)], {
    cwd: copy,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      EVE_TELEMETRY_DISABLED: '1',
      SLACK_SIGNING_SECRET: secret,
      SLACK_BOT_TOKEN: 'xoxb-local-test-only',
      LAB_MOCK_PORT: String(slackPort),
      ACCOUNT_STORE_DIR: store,
      DEEPLINE_BIN: join(copy, 'test', 'fixtures', 'deepline-stub.mjs'),
      ZOOMINFO_ORG_CHART: 'off',
      RESEARCH_MODEL: 'scripted',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  let log = '';
  for (const stream of [server.stdout, server.stderr]) stream.on('data', (data) => (log = (log + data).slice(-13000)));
  t.after(() => {
    try {
      process.kill(-server.pid, 'SIGTERM');
    } catch {
      /* Already exited. */
    }
  });
  const origin = 'http://127.0.0.1:' + port;
  const saved = (domain) => JSON.parse(readFileSync(join(store, domain + '.json'), 'utf8'));

  async function send(payload, form = false, signatureSecret = secret) {
    const body = form ? new URLSearchParams({ payload: JSON.stringify(payload) }).toString() : JSON.stringify(payload);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac('sha256', signatureSecret).update('v0:' + timestamp + ':' + body).digest('hex');
    return fetch(origin + '/eve/v1/slack', {
      method: 'POST',
      headers: { 'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json', 'x-slack-request-timestamp': timestamp, 'x-slack-signature': 'v0=' + signature },
      body,
    });
  }
  async function until(check, what, tries = 400) {
    for (let i = 0; i < tries; i++) {
      const found = await Promise.resolve().then(check).catch(() => null);
      if (found) return found;
      if (server.exitCode !== null) break;
      await sleep(200);
    }
    assert.fail(what + '\n' + requests.map((request) => request.method + ' ' + String(request.text ?? '').slice(0, 80)).join('\n') + '\n' + log);
  }
  const event = (inner) => ({ type: 'event_callback', token: 'unused', team_id: team, api_app_id: 'A0EXAMPLE', event_id: 'Ev' + randomUUID(), event_time: Math.floor(Date.now() / 1000), authorizations: [{ team_id: team, user_id: bot, is_bot: true }], event: inner });
  const at = (seconds) => (Number(root) + seconds).toFixed(6);
  const cards = () => requests.filter((request) => request.method === 'chat.postMessage' && Array.isArray(request.blocks) && actionIds(request).length > 0);

  const challenge = { type: 'url_verification', challenge: 'local-check' };
  await until(async () => (await send(challenge)).ok, 'The agent did not start');
  assert.ok(!(await send(challenge, false, 'wrong')).ok);

  // A rep mentions the app with a domain in a channel. The card is posted in the thread under that message.
  const mention = { type: 'app_mention', user, team, channel, text: `<@${bot}> <http://example.com|example.com>`, ts: root, event_ts: root };
  assert.ok((await send(event(mention))).ok);
  const offer = await until(() => cards()[0], 'No card was posted for the mention');
  assert.deepEqual([offer.channel, offer.thread_ts], [channel, root]);
  assert.deepEqual(actionIds(offer), ['account_research', 'account_dismiss']);
  assert.ok(!hasPlan(offer));
  // Naming an account researches nothing: no record exists until the rep confirms.
  assert.equal(existsSync(join(store, 'example.com.json')), false);

  // Slack delivers the same message again. No second card, and no reply to it.
  assert.ok((await send(event(mention))).ok);
  await sleep(1500);
  assert.equal(cards().length, 1);

  // The rep presses Research. The same message becomes the account's card, and the run begins.
  const card = offer.answered;
  const press = (button, message) =>
    send({ type: 'block_actions', user: { id: user, team_id: team }, team: { id: team }, api_app_id: 'A0EXAMPLE', trigger_id: 'local-trigger', channel: { id: channel }, container: { type: 'message', channel_id: channel, message_ts: card, thread_ts: root }, message: { ts: card, thread_ts: root, text: message.text, blocks: message.blocks }, actions: [button] }, true);
  assert.ok((await press(elements(offer).find((element) => element.action_id === 'account_research'), offer)).ok);
  const running = await until(() => requests.find((request) => request.method === 'chat.update' && request.ts === card), 'The card did not change after Research was pressed');
  assert.equal(running.channel, channel);
  assert.ok(hasPlan(running), 'the card shows the run’s progress');
  assert.deepEqual(actionIds(running), ['account_open']);
  assert.equal(elements(running)[0].url, 'https://cognition-gtm-review.vercel.app/accounts/example.com');

  // The run is the one the account page starts: the scripted pass against the stand-in provider fills the
  // same record, in the account's own session.
  const account = await until(() => {
    const record = saved('example.com');
    return record.run.status !== 'running' && record;
  }, 'The research run did not settle');
  assert.deepEqual([account.run.status, account.run.kind, account.run.mode, account.history.length], ['completed', 'first', 'scripted', 1]);
  assert.equal(account.identity.name, 'Example Systems');
  assert.ok(account.run.sessionId);

  // The durable follower rewrites the card from the record until the run has closed. The last state names
  // the company and who to start with, links to the page, and offers a refresh.
  const finished = await until(() => requests.findLast((request) => request.method === 'chat.update' && request.ts === card && !hasPlan(request) && actionIds(request).includes('account_research')), 'The card did not show the finished run');
  assert.equal(finished.blocks.find((block) => block.type === 'header').text.text, 'Example Systems');
  assert.deepEqual(actionIds(finished), ['account_open', 'account_research']);
  assert.equal(elements(finished)[0].url, 'https://cognition-gtm-review.vercel.app/accounts/example.com');
  const first = account.people[account.recommendation.person];
  assert.ok(JSON.stringify(finished.blocks).includes(first.name), 'the card names the first contact the record holds');
  assert.ok(finished.text.includes('https://cognition-gtm-review.vercel.app/accounts/example.com'));
  // Contact details the run found stay on the account page.
  assert.ok(Object.values(account.people).some((person) => person.email.status === 'found'));
  for (const person of Object.values(account.people)) for (const field of [person.email.value, person.phone.value]) if (field) assert.ok(!JSON.stringify(requests).includes(field), 'a contact detail reached Slack');
  // One message from the offer to the outcome.
  assert.equal(cards().length, 1);
  assert.ok(requests.filter((request) => request.method === 'chat.update').every((request) => request.ts === card && request.channel === channel));
  assert.ok(requests.filter((request) => request.method === 'chat.update').length >= 2);

  // The account page's own Refresh continues the session the Slack click started.
  const refresh = await (await fetch(origin + '/eve/v1/research', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ domain: 'example.com' }) })).json();
  assert.deepEqual([refresh.started, refresh.sessionId], [true, account.run.sessionId]);
  await until(() => {
    const record = saved('example.com');
    return record.run.kind === 'refresh' && record.run.status !== 'running';
  }, 'The refresh from the page did not settle');

  // A question in the account's thread. This server has no model, so it says so to the rep alone and
  // points at the page. It never answers with a sample.
  const question = { type: 'app_mention', user, team, channel, text: `<@${bot}> who should I start with?`, ts: at(30), thread_ts: root, event_ts: at(30) };
  assert.ok((await send(event(question))).ok);
  const note = await until(() => requests.find((request) => request.method === 'chat.postEphemeral' && String(request.text).includes('/accounts/example.com')), 'The question in the thread got no answer');
  assert.equal(note.user, user);

  // Messages that mention nobody, as Slack sends them: plain messages, in the account's thread, in the
  // channel itself and in a thread with no account. Who such a message is for is the agent's to judge,
  // and this server has no model to judge with. So it hears none of them: nothing is posted, to the
  // thread or to the person, and no card is opened, whatever the message asks for. With a model, each
  // would go to the agent as a quiet turn (test/slack-account.test.mjs holds what is heard and what the
  // agent's card tool does).
  //
  // Among them is the mention above as Slack delivers it a second time, as a plain message, which must
  // never be answered twice, and the app's own reply coming back.
  const said = (text, seconds, extra = {}) => ({ type: 'message', channel_type: 'channel', user, team, channel, text, ts: at(seconds), event_ts: at(seconds), ...extra });
  const sentToSlack = () => requests.filter((request) => request.method === 'chat.postMessage' || request.method === 'chat.postEphemeral').length;
  const quiet = sentToSlack();
  for (const unanswered of [
    { ...question, type: 'message', channel_type: 'channel' },
    said('Here is what the record holds.', 32, { thread_ts: root, user: bot, bot_id: 'B0LABBOT', app_id: 'A0EXAMPLE' }),
    said('<@U0COLLEAGUE> can you take this one?', 34, { thread_ts: root }),
    said('why is she the right person to start with?', 35, { thread_ts: root }),
    said('can you research example.org?', 36),
    said('and who should I start with there?', 38, { thread_ts: at(36) }),
    said('lunch?', 40),
  ])
    assert.ok((await send(event(unanswered))).ok);
  await sleep(2500);
  assert.equal(sentToSlack(), quiet, 'a message that mentions nobody was answered by a server with no model');
  assert.equal(cards().length, 1);
  assert.equal(existsSync(join(store, 'example.org.json')), false);

  // A mention that names no company opens nothing.
  const before = requests.filter((request) => request.method === 'chat.postEphemeral').length;
  const hello = { type: 'app_mention', user, team, channel, text: `<@${bot}> hello`, ts: at(60), event_ts: at(60) };
  assert.ok((await send(event(hello))).ok);
  await until(() => requests.filter((request) => request.method === 'chat.postEphemeral').length > before, 'The mention without a domain got no answer');
  assert.equal(cards().length, 1);

  // A mention that only asks to connect Gmail is answered with no model, to the rep alone. This server
  // has no Gmail connector, so that is what it says, and it opens nothing and asks no provider.
  const connect = { type: 'app_mention', user, team, channel, text: `<@${bot}> connect gmail`, ts: at(70), event_ts: at(70) };
  assert.ok((await send(event(connect))).ok);
  const status = await until(() => requests.find((request) => request.method === 'chat.postEphemeral' && request.text === 'Gmail is not set up on this server.'), 'The request to connect Gmail got no answer');
  assert.deepEqual([status.user, status.channel, status.thread_ts], [user, channel, undefined]);
  // A press on an outreach review that does not exist sends nothing and says so to the one who pressed.
  // (test/outreach-delivery.test.mjs holds what a press on a real review does.)
  const stray = { type: 'button', action_id: 'outreach_send', value: 'a'.repeat(24), text: { type: 'plain_text', text: 'Send' } };
  assert.ok((await send({ type: 'block_actions', user: { id: user, team_id: team }, team: { id: team }, api_app_id: 'A0EXAMPLE', trigger_id: 'local-trigger-2', channel: { id: channel }, container: { type: 'message', channel_id: channel, message_ts: at(80), thread_ts: root, is_ephemeral: true }, actions: [stray] }, true)).ok);
  const gone = await until(() => requests.find((request) => request.method === 'chat.postEphemeral' && String(request.text).startsWith('This review can no longer be used.')), 'The press on a review that does not exist got no answer');
  assert.equal(gone.user, user);
  assert.equal(cards().length, 1);
  assert.doesNotMatch(JSON.stringify(requests), /arcwell|meridian|fictional/i);
});
