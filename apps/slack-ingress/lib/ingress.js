// Slack's Request URL for the Account Research Agent app, on a Vercel project of its own (api/slack.js).
//
// The agent's Slack route, /eve/v1/slack on the review project, sits behind that project's password
// protection. Slack cannot pass it, and the secret that does must not ride in a URL that Slack keeps. So
// Slack calls this project instead, for events and for button clicks, and this project is the only thing
// that calls the agent. It needs no machine of ours running.
//
// The address it posts to is the review project's production domain, which Vercel points at whichever
// deployment is the current production release. So a release of the agent changes nothing here: the next
// request reaches the new release. A deployment's own address would keep Slack on the build it names
// (README.md, "The target is production"). One request here:
//
//   is Slack's    Slack's own signature over the body as it arrived, and a timestamp within five minutes,
//                 or it is refused with 401 before anything in it is read.
//   is in scope   a person's mention or message, a button click, or a submission of the app's own email
//                 editor, in the conversations SLACK_ALLOWED_CHANNELS names, from this app and workspace
//                 when those are pinned. The word CHANNELS there names every channel the app is in, and
//                 no direct message. Anything else is answered 200 and dropped, so Slack does not send
//                 it again.
//   goes on       to one address, the Eve Slack route on the agent's production domain, as the bytes Slack
//                 sent, with Slack's timestamp and retry headers, signed with the secret the agent
//                 verifies with. The protection bypass goes in a header, to that address only.
//   is answered   with the agent's own answer when it comes in time. When it does not, Slack is answered
//                 anyway and the delivery is seen through after the response.
//
// A submission of the editor is the one request whose answer Slack acts on: the agent's answer is what
// keeps the editor open with the reason under a field, or turns it into “Checking your changes”. So it is
// waited for longer than a click's (VIEW_ACK_WITHIN_MS), and passed on byte for byte with its content
// type. If it still has not come, Slack is answered 200 with no body, which closes the editor. The
// submission is seen through all the same, and the agent says the outcome in the rep's review in the
// thread, where what they typed is kept.
//
// It reads no account, starts no research and holds no state. Everything a rep sees is still decided by
// apps/agent/agent/channels/slack.ts on the release it forwards to.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

export const SLACK_ROUTE = '/eve/v1/slack';
// Slack waits three seconds from its own send. This is counted from the function's start, so it leaves
// room for the trip here and a cold start.
export const ACK_WITHIN_MS = 1500;
// A submission of the editor waits longer, because Slack acts on the answer. It still leaves room inside
// Slack's three seconds for the trip here and back.
export const VIEW_ACK_WITHIN_MS = 2400;
// The agent's own modal views, by the callback id each is opened with (EDIT_VIEW in the agent's
// lib/slack-outreach.ts). A submission of any other view is not this app's editor and is dropped.
export const EDITOR_VIEWS = new Set(['outreach_editor', 'outreach_editor_save']);
// The word in SLACK_ALLOWED_CHANNELS that stands for every channel: any conversation whose id is a
// channel's (C… or G…). Slack sends this app a channel's messages only where the app is a member, so that
// is the channels it has been added to. A direct message (D…) is never covered by it and is named by its
// own id, as before. The agent reads the same word the same way (allowedChannels in its
// lib/slack-account.ts), and each service holds its own setting.
export const EVERY_CHANNEL = 'CHANNELS';
const CONVERSATION_ID = /^[CGD][A-Z0-9]{6,}$/;
const CHANNEL_ID = /^[CG][A-Z0-9]{6,}$/;
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
const SKEW_SECONDS = 300;
const MAX_BODY_BYTES = 1_000_000;
const RETRY_HEADERS = ['x-slack-retry-num', 'x-slack-retry-reason'];
const DUE = Symbol('due');

// Nothing that looks like a credential or an address reaches a log line, whatever an error carries.
export const redact = (text) =>
  String(text)
    .replace(/(?:xox[a-z]|xapp)-[A-Za-z0-9-]+/g, '[token]')
    .replace(/[a-z]+:\/\/\S+/g, '[address]')
    .slice(0, 200);

// ---------------------------------------------------------------- Settings
// The one address this project posts to. https on a named host, or http on this machine for a test.
// Which host is the operator's to set, and it is the agent's production domain: nothing here can tell a
// production domain from the address of one deployment, so the README says which to give.
export function upstreamTarget(value) {
  let url;
  try {
    url = new URL(String(value ?? '').trim());
  } catch {
    throw new Error(`SLACK_UPSTREAM_URL is not an address. Give the agent’s Slack route in full, on its production domain: https://<production domain>${SLACK_ROUTE}.`);
  }
  const loopback = LOOPBACK.has(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) throw new Error('SLACK_UPSTREAM_URL must be https.');
  if (url.pathname !== SLACK_ROUTE) throw new Error(`SLACK_UPSTREAM_URL must end in ${SLACK_ROUTE}: this project posts to the agent’s Slack route and to nothing else.`);
  if (url.username || url.password || url.search || url.hash) throw new Error('SLACK_UPSTREAM_URL must carry no sign-in, query or fragment. The protection bypass goes in SLACK_UPSTREAM_BYPASS_SECRET.');
  return { href: url.origin + SLACK_ROUTE, loopback };
}

// All from the environment. Half-configured, the project takes nothing, and what it says names the
// settings that are wrong and never a value.
export function ingressConfig(env = process.env) {
  const problems = [];
  const signingSecret = env.SLACK_SIGNING_SECRET?.trim();
  if (!signingSecret) problems.push('SLACK_SIGNING_SECRET is not set: the app’s signing secret from Slack, which every request is verified with.');
  const upstreamSecret = env.SLACK_UPSTREAM_SIGNING_SECRET?.trim();
  if (!upstreamSecret) problems.push('SLACK_UPSTREAM_SIGNING_SECRET is not set: the secret the agent’s deployment verifies with (its own SLACK_SIGNING_SECRET).');
  let target;
  try {
    target = upstreamTarget(env.SLACK_UPSTREAM_URL);
  } catch (error) {
    problems.push(error.message);
  }
  const named = (env.SLACK_ALLOWED_CHANNELS ?? '').split(/[\s,]+/).filter(Boolean).map((id) => id.toUpperCase());
  if (env.SLACK_CHANNEL_MODE?.trim().toUpperCase() === EVERY_CHANNEL) named.push(EVERY_CHANNEL);
  const channels = named.filter((id) => id !== EVERY_CHANNEL);
  if (!named.length) problems.push('SLACK_ALLOWED_CHANNELS is not set: only what happens in the conversations it names is forwarded.');
  else if (channels.some((id) => !CONVERSATION_ID.test(id))) problems.push(`SLACK_ALLOWED_CHANNELS must list conversation ids (C…, G… or D…), or ${EVERY_CHANNEL} for every channel. It takes no “*” and no channel name.`);
  if (problems.length) throw new Error(problems.join('\n'));
  return {
    signingSecret,
    upstreamSecret,
    target,
    channels: new Set(channels),
    // Opted in with the word CHANNELS: every channel, and no direct message that is not named.
    everyChannel: named.includes(EVERY_CHANNEL),
    // Optional pins. Set, they are held on everything that arrives.
    teamId: env.SLACK_TEAM_ID?.trim() || undefined,
    appId: env.SLACK_APP_ID?.trim() || undefined,
    // The agent's deployment is behind Vercel's protection. Never sent to this machine.
    bypass: target.loopback ? undefined : env.SLACK_UPSTREAM_BYPASS_SECRET?.trim() || undefined,
  };
}

// ---------------------------------------------------------------- Slack's signature
// v0= and the hex HMAC-SHA256 of v0:<timestamp>:<body>, over the body's bytes as they are.
const sign = (secret, stamp, raw) => 'v0=' + createHmac('sha256', secret).update(`v0:${stamp}:`).update(raw).digest('hex');

// Why a request is not Slack's, or null when it is. The reason holds nothing from the request.
export function refusal(secret, headers, raw, nowMs = Date.now()) {
  const stamp = headers.get('x-slack-request-timestamp') ?? '';
  const signature = headers.get('x-slack-signature') ?? '';
  if (!/^\d{1,12}$/.test(stamp) || !/^v0=[0-9a-f]{64}$/.test(signature)) return 'no Slack signature';
  if (Math.abs(nowMs / 1000 - Number(stamp)) > SKEW_SECONDS) return 'a timestamp more than five minutes from now';
  return timingSafeEqual(Buffer.from(signature), Buffer.from(sign(secret, stamp, raw))) ? null : 'a signature that does not verify';
}

// ---------------------------------------------------------------- Scope
// A copy of the body, read to decide whether it is forwarded. The bytes themselves go on untouched.
// An event is JSON. A click is a form with one field, payload, holding JSON.
export function read(contentType, raw) {
  const form = String(contentType ?? '').includes('application/x-www-form-urlencoded');
  try {
    const text = new TextDecoder().decode(raw);
    const json = form ? new URLSearchParams(text).get('payload') : text;
    return { form, payload: json ? JSON.parse(json) : null };
  } catch {
    return { form, payload: null };
  }
}

// Whether a verified request is forwarded. The reason for a drop holds no content.
export function inScope(form, payload, config) {
  const no = (reason) => ({ forward: false, reason });
  if (!payload || typeof payload !== 'object') return no('no payload');
  // Slack's handshake when the Request URL is saved. It names no app, workspace or conversation, and the
  // signature has already shown it is this app's.
  if (!form && payload.type === 'url_verification') return typeof payload.challenge === 'string' ? { forward: true, kind: 'url_verification', challenge: payload.challenge } : no('no payload');
  if (config.appId && payload.api_app_id !== config.appId) return no('another app');
  if (config.teamId && (payload.team_id ?? payload.team?.id) !== config.teamId) return no('another workspace');
  // One check for every way in: an event's conversation, a click's, and the one an editor was opened from.
  // A conversation named by its id, or any channel once the setting says CHANNELS. A direct message is
  // taken only by its own id.
  const allowed = (channel, channelType) => {
    if (typeof channel !== 'string') return false;
    const id = channel.toUpperCase();
    return config.channels.has(id) || (config.everyChannel === true && channelType !== 'mpim' && channelType !== 'im' && CHANNEL_ID.test(id));
  };
  if (!form) {
    const event = payload.event;
    if (payload.type !== 'event_callback' || !event || typeof event !== 'object') return no('not an event');
    if (event.type !== 'app_mention' && event.type !== 'message') return no('an event the agent does not answer');
    // The agent's own card and its updates come back as messages. They are never sent round again.
    if (event.bot_id || event.subtype === 'bot_message' || event.message?.bot_id || event.previous_message?.bot_id) return no('written by an app');
    // A G id can be a private channel or a group DM. Only widen message delivery when Slack identifies the channel.
    if (event.type === 'message' && /^G/i.test(event.channel) && !config.channels.has(String(event.channel).toUpperCase()) && event.channel_type !== 'group' && event.channel_type !== 'channel') return no('another conversation');
    if (!allowed(event.channel, event.channel_type)) return no('another conversation');
    return { forward: true, kind: event.type, channel: event.channel, ts: String(event.ts ?? event.message?.ts ?? '') };
  }
  // A submission of the email editor. A modal's payload names no conversation, so the one the editor was
  // opened from is read from what the agent opened the view with: Slack returns that as it was written,
  // inside what it signed, and a person cannot change it. The agent does not rely on it. It reads the
  // conversation, the rep and the draft from its own record of the review.
  if (payload.type === 'view_submission') {
    const view = payload.view;
    const callback = typeof view?.callback_id === 'string' ? view.callback_id : '';
    if (!EDITOR_VIEWS.has(callback)) return no('not the app’s editor');
    let opened;
    try {
      opened = JSON.parse(typeof view.private_metadata === 'string' ? view.private_metadata : '');
    } catch {
      return no('not the app’s editor');
    }
    if (!allowed(opened?.c)) return no('another conversation');
    return { forward: true, kind: 'view ' + callback, channel: opened.c, ts: '', view: true };
  }
  if (payload.type !== 'block_actions') return no('not a button click');
  const channel = payload.channel?.id ?? payload.container?.channel_id;
  if (!allowed(channel, payload.channel?.is_mpim || payload.channel?.name?.startsWith?.('mpdm-') ? 'mpim' : payload.channel?.type)) return no('another conversation');
  const action = String(payload.actions?.[0]?.action_id ?? '').replace(/[^\w:.-]/g, '').slice(0, 60);
  return { forward: true, kind: 'click ' + action, channel, ts: String(payload.container?.message_ts ?? payload.message?.ts ?? '') };
}

// ---------------------------------------------------------------- Delivery
// The request Slack sent, as the agent's route receives it: the same bytes, content type, timestamp and
// retry headers. Only the signature is made here, with the agent's secret over those same bytes. Where
// the agent verifies with Slack's own secret, that is Slack's signature again.
function upstreamRequest(config, sent) {
  return {
    method: 'POST',
    // The route answers itself. A redirect is a refusal, and nothing here follows one.
    redirect: 'manual',
    headers: {
      ...(sent.contentType ? { 'content-type': sent.contentType } : {}),
      'x-slack-request-timestamp': sent.stamp,
      'x-slack-signature': sign(config.upstreamSecret, sent.stamp, sent.raw),
      ...sent.retry,
      ...(config.bypass ? { 'x-vercel-protection-bypass': config.bypass } : {}),
    },
    body: sent.raw,
  };
}

// Posts one request to the agent's route. A failure that shows it did not get through (the connection
// failed, or the answer was 5xx or 429) is tried again. A refusal (any other answer that is not 2xx) is
// not: the same request would be refused again. Nor is a timeout, because the request may have arrived,
// and a second copy of a question would be answered twice.
//
// Until Slack's answer is due, a retry is made only if it starts before then. Past that point with
// nothing in flight, the failure is the answer: Slack sends an event again, and a rep presses the button
// again. Once the answer has gone without waiting for this (state.late), nobody else will send it, so
// every attempt is made.
export async function deliver(config, sent, state, deps = {}) {
  const http = deps.http ?? fetch;
  const wait = deps.wait ?? sleep;
  const now = deps.now ?? Date.now;
  const attempts = deps.attempts ?? 3;
  const init = upstreamRequest(config, sent);
  let error = 'not sent';
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await http(config.target.href, { ...init, signal: AbortSignal.timeout(deps.timeoutMs ?? 15_000) });
      const body = new Uint8Array(await response.arrayBuffer().catch(() => new ArrayBuffer(0)));
      if (response.ok) return { ok: true, status: response.status, attempts: attempt, body, contentType: response.headers.get('content-type') };
      error = 'HTTP ' + response.status;
      if (response.status < 500 && response.status !== 429) return { ok: false, refused: true, error, attempts: attempt };
    } catch (failure) {
      if (failure?.name === 'TimeoutError' || failure?.name === 'AbortError') return { ok: false, unknown: true, error: 'no answer in time, so it may or may not have arrived', attempts: attempt };
      error = redact(failure?.cause?.code ?? failure?.message ?? failure);
    }
    if (attempt === attempts) break;
    const pause = 250 * attempt * attempt;
    if (!state.late && now() + pause >= state.ackBy) return { ok: false, error, attempts: attempt };
    await wait(pause);
  }
  return { ok: false, error, attempts };
}

// Vercel keeps a function running after its response for a promise handed to the request's waitUntil.
// This is where @vercel/functions finds it, read here so the project installs no package.
export function background() {
  const context = globalThis[Symbol.for('@vercel/request-context')]?.get?.();
  return typeof context?.waitUntil === 'function' ? (promise) => context.waitUntil(promise) : undefined;
}

const plain = (status, text, headers = {}) => new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...headers } });

// What Slack is told once the delivery's outcome is known.
function answer(outcome) {
  // The agent's own answer: the challenge for a handshake, and whatever it says to an event or a click.
  if (outcome.ok) return new Response(outcome.body, { status: 200, headers: { 'content-type': outcome.contentType || 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
  // Refused once is refused every time, so Slack is told not to send it again.
  if (outcome.refused) return plain(502, 'not delivered', { 'x-slack-no-retry': '1' });
  // It may have arrived. Another copy could be answered twice.
  if (outcome.unknown) return plain(200, '');
  // It did not get through. Slack sends an event again, and shows a click as failed.
  return plain(503, 'not delivered');
}

// One line for each delivery: what kind of thing, where, and how it went. Never content, never a secret.
function report(log, verdict, outcome, state) {
  const what = [verdict.kind, verdict.channel, verdict.ts].filter(Boolean).join(' ');
  if (outcome.ok) return log.info(`forwarded ${what} → ${outcome.status}${outcome.attempts > 1 ? ` (attempt ${outcome.attempts})` : ''}`);
  log.error(
    `NOT DELIVERED ${what}: ${outcome.error}, after ${outcome.attempts} ${outcome.attempts === 1 ? 'attempt' : 'attempts'}.` +
      (outcome.refused ? ' The agent’s route refused it: 401 or 403 is SLACK_UPSTREAM_SIGNING_SECRET or SLACK_UPSTREAM_BYPASS_SECRET, a redirect is the bypass, and 404 is SLACK_UPSTREAM_URL or a production release without the Slack channel.' : '') +
      (state.answered ? ' Slack had already been answered, so it will not send this again.' : ''),
  );
}

// ---------------------------------------------------------------- The request
export async function handle(request, env = process.env, deps = {}) {
  const log = deps.log ?? console;
  const now = deps.now ?? Date.now;
  const started = now();

  let config;
  try {
    config = ingressConfig(env);
  } catch (error) {
    log.error('The Slack ingress is not configured, so it takes nothing:\n' + error.message);
    return plain(503, 'not configured');
  }

  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return plain(413, 'too large');
  // The body exactly as it arrived. It is verified, and forwarded, as these bytes.
  const raw = new Uint8Array(await request.arrayBuffer());
  if (raw.byteLength > MAX_BODY_BYTES) return plain(413, 'too large');
  const refused = refusal(config.signingSecret, request.headers, raw, now());
  if (refused) {
    log.warn(`Refused a request with ${refused}.`);
    return plain(401, 'unauthorized');
  }

  const contentType = request.headers.get('content-type') ?? '';
  const { form, payload } = read(contentType, raw);
  const verdict = inScope(form, payload, config);
  if (!verdict.forward) {
    log.info(`dropped: ${verdict.reason}`);
    return plain(200, 'ok');
  }

  const sent = {
    raw,
    contentType,
    stamp: request.headers.get('x-slack-request-timestamp'),
    retry: Object.fromEntries(RETRY_HEADERS.flatMap((name) => (request.headers.get(name) === null ? [] : [[name, request.headers.get(name)]]))),
  };
  const state = { ackBy: started + (verdict.view ? VIEW_ACK_WITHIN_MS : ACK_WITHIN_MS), late: false, answered: false };
  const delivery = deliver(config, sent, state, deps)
    .catch((error) => ({ ok: false, error: redact(error?.message ?? error), attempts: 0 }))
    .then((outcome) => {
      report(log, verdict, outcome, state);
      return outcome;
    });

  // Whichever comes first: the delivery's outcome, or the moment Slack's answer is due. From that moment
  // the delivery makes all its attempts, since the answer no longer waits for it.
  const stop = new AbortController();
  const due = (deps.due ?? ((ms, signal) => sleep(ms, undefined, { signal }).catch(() => undefined)))(Math.max(0, state.ackBy - now()), stop.signal).then(() => {
    state.late = true;
    return DUE;
  });
  const first = await Promise.race([delivery, due]);
  stop.abort();
  if (first !== DUE) return answer(first);

  // Something is in flight, so it may have arrived. Slack is answered now, and the delivery carries on
  // after the response. Where nothing can keep it running, the answer waits for it instead.
  const keep = deps.waitUntil ?? background();
  if (!keep) return answer(await delivery);
  state.answered = true;
  keep(delivery);
  return plain(200, verdict.challenge ?? '');
}
