#!/usr/bin/env node
// The Socket Mode relay for the Slack app (Account Research Agent). Run it where it can stay running:
// while it is up, a mention or a click in the allowed conversations reaches the agent's Slack route.
// While it is down, Slack delivers them to nobody. lib/slack-relay.mjs holds what it forwards and where.
//
//   node scripts/slack-socket.mjs                     connect, and forward until stopped
//   node scripts/slack-socket.mjs --check             read the settings and prove the route takes this signature
//   node scripts/slack-socket.mjs --replay --channel C… --ts 1765250000.000100 [--thread-ts …]
//                                                     put one missed mention through the route, as itself
//
// Settings, all from the environment and none printed:
//   SLACK_APP_TOKEN                  the app-level token (xapp-…, connections:write). Not needed to replay
//   SLACK_SIGNING_SECRET             the app's signing secret, the one the agent verifies with
//   SLACK_RELAY_TARGET               https://<deployment>/eve/v1/slack, or http://127.0.0.1:<port>/eve/v1/slack
//   SLACK_ALLOWED_CHANNELS           the conversation ids to forward from
//   SLACK_TEAM_ID, SLACK_APP_ID      optional pins on what arrives
//   VERCEL_AUTOMATION_BYPASS_SECRET  optional, for a deployment behind Vercel's protection
//   SLACK_BOT_TOKEN                  only to replay: reads the message and names the app's own user
//
// It needs Node's own WebSocket (Node 22 and later) and no package.
import { parseArgs } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import { forward, mentionEvent, redact, relayConfig, relayable, replayable } from '../lib/slack-relay.mjs';

const { values: flags } = parseArgs({
  options: { check: { type: 'boolean' }, replay: { type: 'boolean' }, channel: { type: 'string' }, ts: { type: 'string' }, 'thread-ts': { type: 'string' }, user: { type: 'string' }, text: { type: 'string' } },
});
const say = (...parts) => console.log(new Date().toISOString(), ...parts);
const fail = (message) => {
  console.error(redact(message));
  process.exit(1);
};

let config;
try {
  config = relayConfig();
} catch (error) {
  fail(error.message);
}
const scope = `${[...config.channels].join(', ')} → ${config.target.host}${config.bypass ? ' (with the protection bypass)' : ''}`;

// Slack's Web API, for the two things the relay asks it: a socket address, and, to replay, one message.
async function slack(method, token, params = {}) {
  const response = await fetch('https://slack.com/api/' + method, {
    method: 'POST',
    redirect: 'error',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
    signal: AbortSignal.timeout(15_000),
  });
  const result = await response.json().catch(() => null);
  return result && typeof result === 'object' ? result : { ok: false, error: 'http_' + response.status };
}
// Slack's own handshake with a Request URL. The route answers it only when the signature verifies, so a
// pass means the address is right, the deployment lets the relay in, and the signing secret is the agent's.
async function routeReady() {
  const result = await forward(config, { type: 'url_verification', challenge: 'relay-check' }, false, { attempts: 1 });
  return result.ok ? null : result.error;
}

// ---------------------------------------------------------------- Check
if (flags.check) {
  const problem = await routeReady();
  if (problem) fail(`The agent’s Slack route at ${config.target.host} did not take the relay’s signed request: ${problem}. 401 or 403 is the signing secret or the deployment’s protection. 404 is the address.`);
  say('Ready.', scope);
  process.exit(0);
}

// ---------------------------------------------------------------- Replay
if (flags.replay) {
  const botToken = process.env.SLACK_BOT_TOKEN?.trim();
  if (!botToken) fail('SLACK_BOT_TOKEN is not set. Replaying needs it to read the message from Slack and to name the app’s own user.');
  const channel = String(flags.channel ?? '').toUpperCase();
  const ts = String(flags.ts ?? '');
  if (!config.channels.has(channel)) fail('Give --channel with one of the conversation ids in SLACK_ALLOWED_CHANNELS.');
  const who = await slack('auth.test', botToken);
  if (!who.ok) fail('Slack did not accept the bot token: ' + who.error);
  if (config.teamId && who.team_id !== config.teamId) fail('The bot token belongs to another workspace than SLACK_TEAM_ID.');
  // The message as Slack holds it, so what is replayed is what was written. --user and --text stand in
  // only where the app cannot read the conversation's history.
  let message;
  if (flags.user && flags.text) message = { ts, user: flags.user, text: flags.text, ...(flags['thread-ts'] ? { thread_ts: flags['thread-ts'] } : {}) };
  else {
    const read = flags['thread-ts']
      ? await slack('conversations.replies', botToken, { channel, ts: flags['thread-ts'], oldest: ts, latest: ts, inclusive: 'true', limit: '5' })
      : await slack('conversations.history', botToken, { channel, oldest: ts, latest: ts, inclusive: 'true', limit: '1' });
    if (!read.ok) fail(`Slack would not return the message (${read.error}). The app needs the conversation’s history scope, or give the message yourself with --user U… and --text '…' exactly as it was written.`);
    message = (read.messages ?? []).find((entry) => entry.ts === ts);
  }
  const refused = replayable(message, who.user_id);
  if (refused) fail(refused);
  const event = mentionEvent({ teamId: who.team_id, appId: config.appId, botUserId: who.user_id, channel, message });
  const verdict = relayable('events_api', event, config);
  if (!verdict.forward) fail('That message is outside what the relay forwards: ' + verdict.reason + '.');
  const result = await forward(config, event, false);
  if (!result.ok) fail(`The mention at ${ts} was not delivered: ${result.error}.`);
  say('replayed app_mention', channel, ts, '→', result.status);
  process.exit(0);
}

// ---------------------------------------------------------------- The socket
const appToken = process.env.SLACK_APP_TOKEN?.trim();
if (!appToken) fail('SLACK_APP_TOKEN is not set: the app-level token (xapp-…) with connections:write, from the app’s Basic Information page.');
if (typeof WebSocket !== 'function') fail('This Node has no WebSocket. Run the relay on Node 22 or later.');
const notReady = await routeReady();
if (notReady) fail(`The agent’s Slack route at ${config.target.host} did not take the relay’s signed request: ${notReady}. Nothing was connected. Run with --check once it is fixed.`);

const sockets = new Set();
let stopping = false;
let failures = 0;

async function deliver(type, payload) {
  const verdict = relayable(type, payload, config);
  if (!verdict.forward) return;
  const result = await forward(config, payload, verdict.form);
  if (result.ok) return say(verdict.kind, verdict.channel, verdict.ts, '→', result.status, result.attempts > 1 ? `(attempt ${result.attempts})` : '');
  say(verdict.kind, verdict.channel, verdict.ts, 'NOT DELIVERED:', result.error + '.', verdict.kind === 'app_mention' ? `Replay: npm run slack:socket -- --replay --channel ${verdict.channel} --ts ${verdict.ts}${payload.event?.thread_ts && payload.event.thread_ts !== verdict.ts ? ' --thread-ts ' + payload.event.thread_ts : ''}` : '');
}
function receive(socket, data) {
  let envelope;
  try {
    envelope = JSON.parse(String(data));
  } catch {
    return;
  }
  if (envelope.type === 'hello') {
    const app = envelope.connection_info?.app_id;
    if (config.appId && app && app !== config.appId) return stop(1, 'The app token belongs to another app than SLACK_APP_ID.');
    failures = 0;
    // The newest connection carries on alone. An older one is closed once this one is up.
    for (const other of sockets) if (other !== socket) other.close();
    return say('Connected.', scope);
  }
  if (envelope.type === 'disconnect') {
    if (envelope.reason === 'link_disabled') return stop(1, 'Slack says Socket Mode is switched off for this app.');
    // Slack is about to close this connection. Open its replacement first.
    return void connect();
  }
  if (!envelope.envelope_id) return;
  // Slack is told at once that the envelope arrived, so it sends it once. Getting it to the agent is
  // the relay's work from here, and a delivery that fails is said above with what to replay.
  try {
    socket.send(JSON.stringify({ envelope_id: envelope.envelope_id }));
  } catch {
    /* The connection closed under it. Slack sends the envelope again on another, and the agent tells a repeat. */
  }
  deliver(envelope.type, envelope.payload).catch((error) => say('forward failed:', redact(error?.message ?? error)));
}
async function connect() {
  if (stopping) return;
  try {
    const opened = await slack('apps.connections.open', appToken);
    if (!opened.ok || typeof opened.url !== 'string') throw new Error('apps.connections.open: ' + (opened.error ?? 'no address'));
    const socket = new WebSocket(opened.url);
    sockets.add(socket);
    socket.addEventListener('message', (message) => receive(socket, message.data));
    socket.addEventListener('error', () => undefined);
    socket.addEventListener('close', () => {
      sockets.delete(socket);
      if (!stopping && sockets.size === 0) retry('The connection closed.');
    });
  } catch (error) {
    if (sockets.size === 0) retry(redact(error?.message ?? error));
  }
}
async function retry(why) {
  failures++;
  const wait = Math.min(60_000, 1000 * 2 ** Math.min(failures, 6));
  say(`${why} Mentions and clicks are not reaching the agent. Connecting again in ${Math.round(wait / 1000)}s.`);
  await sleep(wait);
  await connect();
}
function stop(code, why) {
  if (stopping) return;
  stopping = true;
  if (why) console.error(redact(why));
  for (const socket of sockets) socket.close();
  setTimeout(() => process.exit(code), 300);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
await connect();
// A connection can die without a close. A fresh one every twenty minutes bounds how long that goes unseen.
setInterval(() => void connect(), 20 * 60_000);
