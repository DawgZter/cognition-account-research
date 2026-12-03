import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHmac, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { once } from 'node:events';
import { accounts, brief, detail, progress } from '../lib/cards.mjs';

test('Every displayed button has a matching account-specific view', () => {
  for (const key of Object.keys(accounts)) {
    const queue = [brief(key)];
    const visited = new Set();
    while (queue.length) {
      const card = queue.pop();
      assert.ok(card.text);
      for (const block of card.blocks.filter(b => b.type === 'actions')) {
        for (const button of block.elements) {
          if (visited.has(button.action_id)) continue;
          visited.add(button.action_id);
          const target = detail(button.value, button.action_id.slice(4));
          assert.ok(target, button.action_id);
          queue.push(target);
        }
      }
    }
    assert.ok(visited.has('lab_evidence'));
    assert.equal(visited.has('lab_shorter'), key === 'arcwell');
  }
  assert.equal(detail('meridian', 'email'), null);
  assert.equal(detail('__proto__', 'email'), null);
  assert.equal(progress('arcwell', 1, true).blocks[0].tasks[1].status, 'error');
});

const listen = async server => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
};

test('signed Slack event runs the Eve tool; signed button delivers a private draft', { timeout: 80000 }, async t => {
  const requests = [];
  const team = 'T0EXAMPLE', user = 'U0EXAMPLE', bot = 'U0LABBOT', channel = 'D0EXAMPLE';
  const secret = randomUUID();
  const root = (Date.now() / 1000).toFixed(6);
  const mock = createServer(async (req, res) => {
    let raw = '';
    for await (const part of req) raw += part;
    const body = raw.startsWith('{') ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw));
    if (typeof body.blocks === 'string') body.blocks = JSON.parse(body.blocks);
    const method = req.url.split('/').at(-1);
    requests.push({ method, ...body });
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify({ ok: true, ts: (Number(root) + requests.length).toFixed(6), channel,
      team_id: team, user_id: bot, bot_id: 'B0LABBOT', messages: [], members: [bot, user],
      ...(method === 'conversations.info' ? { channel: { id: channel, is_im: true } } : {}),
      ...(method === 'users.info' ? { user: { id: user, name: 'rep', is_bot: false, team_id: team } } : {})
    }));
  });
  const port = await listen(mock);
  t.after(() => mock.close());
  const probe = createServer();
  const appPort = await listen(probe);
  await new Promise(resolve => probe.close(resolve));
  const app = spawn('./node_modules/.bin/eve', ['dev','--no-ui','--no-default-extensions','--host','127.0.0.1','--port',String(appPort)], {
    env: { PATH: process.env.PATH, HOME: process.env.HOME, SLACK_SIGNING_SECRET: secret,
      SLACK_BOT_TOKEN: 'xoxb-local-test-only', LAB_MOCK_PORT: String(port), EVE_TELEMETRY_DISABLED: '1' },
    stdio: ['ignore','pipe','pipe'], detached: true
  });
  let log = '';
  for (const stream of [app.stdout, app.stderr]) stream.on('data', data => { log = (log + data).slice(-13000); });
  t.after(() => { try { process.kill(-app.pid, 'SIGTERM'); } catch { /* already exited */ } });
  const url = 'http://127.0.0.1:' + appPort + '/eve/v1/slack';
  async function send(payload, form = false, signatureSecret = secret) {
    const body = form ? new URLSearchParams({ payload: JSON.stringify(payload) }).toString() : JSON.stringify(payload);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const sig = createHmac('sha256', signatureSecret).update('v0:' + timestamp + ':' + body).digest('hex');
    return fetch(url, { method: 'POST', headers: {
      'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json',
      'x-slack-request-timestamp': timestamp, 'x-slack-signature': 'v0=' + sig
    }, body });
  }
  async function until(predicate, description) {
    for (let i = 0; i < 100; i++) {
      const found = await predicate();
      if (found) return found;
      if (app.exitCode !== null) break;
      await sleep(200);
    }
    assert.fail(description + '\n' + requests.map(r => r.method + ' ' + (r.text || '')).join('\n') + '\n' + log);
  }
  const challenge = { type: 'url_verification', challenge: 'local-check' };
  await until(async () => { try { return (await send(challenge)).ok; } catch { return false; } }, 'Eve startup');
  assert.ok(!(await send(challenge,false,'wrong')).ok);
  const envelope = { type: 'event_callback', team_id: team, api_app_id: 'A0EXAMPLE', event_id: randomUUID(),
    event_time: Math.floor(Date.now()/1000), authorizations: [{ team_id: team, user_id: bot, is_bot: true }],
    event: { type: 'message', channel_type:'im', channel, user, text:'Research Arcwell', ts: root, event_ts: root } };
  assert.ok((await send({ ...envelope, event_id: randomUUID(), event: {
    type: 'assistant_thread_started', assistant_thread: { channel_id: channel, thread_ts: root, user_id: user }
  }})).ok);
  await until(() => requests.find(r => r.method === 'assistant.threads.setSuggestedPrompts'), 'Suggested prompts');
  assert.ok((await send(envelope)).ok);
  const post = await until(() => requests.find(r => r.method === 'chat.postMessage' && r.text?.includes('Start with the SDK')), 'Account brief');
  assert.ok(requests.some(r => r.blocks?.some(b => b.type === 'plan')));
  const button = post.blocks.flatMap(b => b.elements || []).find(el => el.action_id === 'lab_email');
  const response = await send({ type: 'block_actions', user: { id: user, team_id: team }, team: { id: team },
    api_app_id: 'A0EXAMPLE', trigger_id:'local-trigger', channel:{ id:channel }, container: { type:'message', channel_id:channel, message_ts:root },
    message:{ ts:root, thread_ts:root, text:post.text, blocks:post.blocks }, actions:[button] }, true);
  assert.ok(response.ok);
  const draft = await until(() => requests.find(r => r.method === 'chat.postEphemeral' && r.text?.includes('Email draft')), 'Private draft');
  assert.equal(draft.user,user);
  assert.ok((await send({ ...envelope, event_id: randomUUID(), event: {
    ...envelope.event, ts: (Number(root) + 4).toFixed(6), thread_ts: root, text: 'make it shorter'
  }})).ok);
  await until(() => requests.some(r => r.method === 'chat.postMessage' &&
    JSON.stringify(r).includes('judge the PR')), 'Thread remembers the sample on a revision');
  assert.ok(requests.some(r => r.method === 'assistant.threads.setStatus'));
  const observedStatuses = requests.flatMap(r => r.blocks || []).filter(b => b.type === 'plan');
  assert.ok(observedStatuses.some(b => b.tasks.some(task => task.status === 'in_progress')));
  const secondRoot = (Number(root) + 8).toFixed(6);
  assert.ok((await send({ ...envelope, event_id: randomUUID(), event: {
    ...envelope.event, ts: secondRoot, event_ts: secondRoot, text: 'Research Meridian'
  }})).ok);
  const thin = await until(() => requests.find(r => r.method === 'chat.postMessage' &&
    r.text?.includes('migration is still a hypothesis')), 'Thin evidence brief');
  const controls = thin.blocks.flatMap(b => b.elements || []).map(el => el.action_id);
  assert.ok(controls.includes('lab_gaps'));
  assert.ok(!controls.includes('lab_email'));
  assert.ok(requests.some(r => r.blocks?.some(b => b.type === 'plan' &&
    b.tasks.every(task => task.status === 'complete'))));
});
