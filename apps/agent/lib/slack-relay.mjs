// The Socket Mode relay's rules, apart from the socket itself (scripts/slack-socket.mjs).
//
// The Slack app delivers over Socket Mode: Slack pushes events and clicks down a WebSocket the app opens,
// and calls no URL. The agent's Slack handler is an HTTP route that takes only requests carrying Slack's
// signature. The relay joins the two and is nothing more: it takes what arrives on the socket, keeps what
// is in scope, and posts it to that one route exactly as Slack would have, signed with the app's signing
// secret. It reads no account, starts no research and holds no state. Everything a rep sees is still
// decided by agent/channels/slack.ts on the server it forwards to.
//
// What it will forward, and where, is fixed by its settings before it connects:
//   where   one address, the Eve Slack route of a named https deployment, or of this machine for QA.
//           A redirect is an error, so the signature and the bypass secret go nowhere else.
//   what    mentions and messages written by people, and button clicks, in the conversations
//           SLACK_ALLOWED_CHANNELS names, from this app and workspace when those are pinned.
import { createHmac } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

export const SLACK_ROUTE = '/eve/v1/slack';
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

// Tokens and secrets never reach a log line, whatever an error message carries.
export const redact = (text) =>
  String(text)
    .replace(/(?:xox[a-z]|xapp)-[A-Za-z0-9-]+/g, '[token]')
    .replace(/wss?:\/\/\S+/g, '[socket address]')
    .slice(0, 300);

// The one address the relay posts to. https on a named host, or http on this machine.
export function relayTarget(value) {
  let url;
  try {
    url = new URL(String(value ?? '').trim());
  } catch {
    throw new Error(`SLACK_RELAY_TARGET is not an address. Give the Eve Slack route in full, such as https://<deployment>${SLACK_ROUTE}.`);
  }
  const loopback = LOOPBACK.has(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) throw new Error('SLACK_RELAY_TARGET must be https, or http on this machine (127.0.0.1 or localhost).');
  if (url.pathname !== SLACK_ROUTE) throw new Error(`SLACK_RELAY_TARGET must end in ${SLACK_ROUTE}: the relay posts to the agent’s Slack route and to nothing else.`);
  if (url.username || url.password || url.search || url.hash) throw new Error('SLACK_RELAY_TARGET must carry no sign-in, query or fragment. The protection bypass goes in VERCEL_AUTOMATION_BYPASS_SECRET.');
  return { href: url.origin + SLACK_ROUTE, host: url.host, loopback };
}

// The relay's settings, all from the environment. It refuses to start half-configured, and names what is
// missing without printing a value.
export function relayConfig(env = process.env) {
  const problems = [];
  const signingSecret = env.SLACK_SIGNING_SECRET?.trim();
  if (!signingSecret) problems.push('SLACK_SIGNING_SECRET is not set: the app’s signing secret, the same one the agent verifies with.');
  let target;
  try {
    target = relayTarget(env.SLACK_RELAY_TARGET);
  } catch (error) {
    problems.push(error.message);
  }
  const channels = (env.SLACK_ALLOWED_CHANNELS ?? '').split(/[\s,]+/).filter(Boolean).map((id) => id.toUpperCase());
  if (!channels.length) problems.push('SLACK_ALLOWED_CHANNELS is not set: the relay forwards only from the conversations it names.');
  else if (channels.includes('*') || channels.some((id) => !/^[CGD][A-Z0-9]{6,}$/.test(id))) problems.push('SLACK_ALLOWED_CHANNELS must list conversation ids (C…, G… or D…). The relay does not take “*” or a channel’s name.');
  if (problems.length) throw new Error(problems.join('\n'));
  return {
    signingSecret,
    target,
    channels: new Set(channels),
    // Optional pins. Set, they are held on everything that arrives.
    teamId: env.SLACK_TEAM_ID?.trim() || undefined,
    appId: env.SLACK_APP_ID?.trim() || undefined,
    // A deployment behind Vercel's protection. Never sent to this machine.
    bypass: target.loopback ? undefined : env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim() || undefined,
  };
}

// Whether one thing off the socket is forwarded. `type` is the envelope's: events_api or interactive.
// Anything else, and anything out of scope, is dropped with the reason, which holds no content.
export function relayable(type, payload, config) {
  const no = (reason) => ({ forward: false, reason });
  if (!payload || typeof payload !== 'object') return no('no payload');
  if (config.appId && payload.api_app_id !== config.appId) return no('another app');
  if (config.teamId && (payload.team_id ?? payload.team?.id) !== config.teamId) return no('another workspace');
  const inScope = (channel) => typeof channel === 'string' && config.channels.has(channel.toUpperCase());
  if (type === 'events_api') {
    const event = payload.event;
    if (payload.type !== 'event_callback' || !event || typeof event !== 'object') return no('not an event');
    if (event.type !== 'app_mention' && event.type !== 'message') return no('an event the agent does not answer');
    // The agent's own card and its updates come back as messages. They are never sent round again.
    if (event.bot_id || event.subtype === 'bot_message' || event.message?.bot_id || event.previous_message?.bot_id) return no('written by an app');
    if (!inScope(event.channel)) return no('another conversation');
    return { forward: true, form: false, kind: event.type, channel: event.channel, ts: String(event.ts ?? event.message?.ts ?? '') };
  }
  if (type === 'interactive') {
    if (payload.type !== 'block_actions') return no('not a button click');
    const channel = payload.channel?.id ?? payload.container?.channel_id;
    if (!inScope(channel)) return no('another conversation');
    const action = String(payload.actions?.[0]?.action_id ?? '').replace(/[^\w:.-]/g, '').slice(0, 60);
    return { forward: true, form: true, kind: 'click ' + action, channel, ts: String(payload.container?.message_ts ?? payload.message?.ts ?? '') };
  }
  return no('not forwarded');
}

// The request Slack itself would have sent: the same body, the same two headers, signed with the app's
// signing secret at the moment it is sent. An event goes as JSON and a click as a form field.
export function signedRequest(config, payload, form = false, nowMs = Date.now()) {
  const body = form ? new URLSearchParams({ payload: JSON.stringify(payload) }).toString() : JSON.stringify(payload);
  const stamp = String(Math.floor(nowMs / 1000));
  const signature = 'v0=' + createHmac('sha256', config.signingSecret).update(`v0:${stamp}:${body}`).digest('hex');
  return {
    url: config.target.href,
    init: {
      method: 'POST',
      // The route answers itself. Anywhere else is not where this was meant to go.
      redirect: 'error',
      headers: {
        'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json',
        'x-slack-request-timestamp': stamp,
        'x-slack-signature': signature,
        ...(config.bypass ? { 'x-vercel-protection-bypass': config.bypass } : {}),
      },
      body,
    },
  };
}

// Posts one payload to the route. A failure that shows the request did not get through (the connection
// failed, or the server answered 5xx or 429) is tried again, signed afresh. A refusal (4xx) is not: the
// same request would be refused again. Nor is a timeout, because the request may have arrived, and a
// second copy of a question would be answered twice. The outcome says which, and never holds content.
export async function forward(config, payload, form = false, deps = {}) {
  const http = deps.http ?? fetch;
  const wait = deps.wait ?? sleep;
  const attempts = deps.attempts ?? 3;
  let error = 'not sent';
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const { url, init } = signedRequest(config, payload, form);
    try {
      const response = await http(url, { ...init, signal: AbortSignal.timeout(deps.timeoutMs ?? 20_000) });
      await response.arrayBuffer().catch(() => undefined);
      if (response.ok) return { ok: true, status: response.status, attempts: attempt };
      error = 'HTTP ' + response.status;
      if (response.status < 500 && response.status !== 429) return { ok: false, error, attempts: attempt };
    } catch (failure) {
      if (failure?.name === 'TimeoutError' || failure?.name === 'AbortError') return { ok: false, error: 'no answer in time, so it may or may not have arrived', attempts: attempt };
      error = redact(failure?.cause?.code ?? failure?.message ?? failure);
    }
    if (attempt < attempts) await wait(1000 * attempt * attempt);
  }
  return { ok: false, error, attempts };
}

// ---------------------------------------------------------------- Replaying a missed mention
// A mention Slack delivered to nobody, because no socket was open, can be put through the handler later.
// It is rebuilt from the message as Slack holds it, with its own timestamp, so the agent treats it as
// that message: the card lands in its thread, and a mention the agent did handle is recognised and
// posts nothing twice (the thread's record holds the timestamp).
const TS = /^\d{10}\.\d{6}$/;
// Whether a message can be replayed as a mention of the app: a person wrote it, and it mentions the app.
export function replayable(message, botUserId) {
  if (!message || typeof message !== 'object') return 'No message was found at that timestamp.';
  if (!TS.test(String(message.ts ?? ''))) return 'The timestamp is not a Slack message ts, such as 1765250000.000100.';
  if (message.thread_ts !== undefined && !TS.test(String(message.thread_ts))) return 'The thread timestamp is not a Slack message ts.';
  if (message.bot_id || message.subtype) return 'That message was not written by a person.';
  if (!/^[UW][A-Z0-9]{6,}$/.test(String(message.user ?? ''))) return 'The message has no author’s user id (U…).';
  if (!botUserId || !String(message.text ?? '').includes(`<@${botUserId}>`)) return 'The message does not mention the app, so Slack would not have delivered it as a mention.';
  return null;
}
// The event Slack sends for a mention, for that message. Its id is made from the timestamp, so replaying
// one message twice is the same event twice.
export function mentionEvent({ teamId, appId, botUserId, channel, message }) {
  const ts = String(message.ts);
  return {
    type: 'event_callback',
    team_id: teamId,
    ...(appId ? { api_app_id: appId } : {}),
    event: { type: 'app_mention', user: message.user, text: String(message.text), ts, channel, event_ts: ts, ...(message.thread_ts && message.thread_ts !== ts ? { thread_ts: String(message.thread_ts) } : {}), ...(teamId ? { team: teamId } : {}) },
    event_id: 'EvREPLAY' + ts.replace(/\D/g, ''),
    event_time: Math.floor(Number(ts)),
    authorizations: [{ team_id: teamId, user_id: botUserId, is_bot: true }],
  };
}
