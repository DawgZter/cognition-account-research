// Checks for the send review on a researched account: what the route under an account admits, what it
// hands the agent, and what the review says. Run with `npm test`. Nothing here leaves the process: the
// agent is stood in for by a function. What a review may send, and who may press it, is the agent's to
// hold and is checked there (apps/agent/test/outreach-intent.test.mjs).
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

process.env.ACCOUNT_STORE_DIR = mkdtempSync(join(tmpdir(), 'review-test-'));
for (const name of ['GTM_HOSTED_SNAPSHOT', 'ACCOUNT_STORE', 'VERCEL', 'NEXT_PUBLIC_LOGO_CLIENT_ID']) delete process.env[name];
const review = await import('./review.ts');
const { LINK_FIRST, REP_COOKIE, REP_MARK, actLabel, leadAct, reviewHeading, reviewOutcome, reviewSender, reviewStopped } = await import('./review-copy.ts');

// A session as the agent hands one out: 43 characters that read in an address.
const SESSION = 'S'.repeat(43);
const page = { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' };
const linked = { ...page, cookie: `theme=dark; ${REP_COOKIE}=${SESSION}; ${REP_MARK}=1` };
// The agent, stood in for: it keeps what it was asked and answers as told.
const agent = (answer: { status: number; body: any } | null) => {
  const calls: { path: string; init: any }[] = [];
  return { calls, ask: (async (path: string, init: any) => (calls.push({ path, init }), answer)) as any };
};
const at = (domain: string) => `https://gtm.example/accounts/${domain}/review`;
const get = (domain: string, ask: any, headers: Record<string, string> = linked) => review.readReview(new Request(at(domain), { headers }), domain, { ask });
const post = (domain: string, ask: any, body: object, headers: Record<string, string> = linked) => review.postReview(new Request(at(domain), { method: 'POST', headers, body: JSON.stringify(body) }), domain, { ask });
const read = async (response: Response | Promise<Response>) => {
  const answered = await response;
  return [answered.status, await answered.json()] as [number, any];
};
const OFFER = { id: 'a'.repeat(24), channel: 'email', state: 'offered', to: { name: 'Mae Jemison', address: 'sandbox@cognition.example' }, from: 'rep@cognition.example', subject: 'Retiring Java 8', text: 'Hi Mae,\n\nThe body.', sandbox: true, acts: ['send', 'save', 'discard'] } as any;

test('the browser’s session is read from its own cookie and from nowhere else', () => {
  const of = (cookie?: string) => review.sessionOf(new Request(at('northwind.example'), { headers: cookie === undefined ? {} : { cookie } }));
  assert.equal(of(`${REP_COOKIE}=${SESSION}`), SESSION);
  assert.equal(of(`a=b; ${REP_COOKIE}=${SESSION} ; c=d`), SESSION);
  // No cookie, another cookie, the mark alone, and a value that is no session.
  for (const none of [undefined, '', 'a=b', `${REP_MARK}=1`, `${REP_COOKIE}=`, `${REP_COOKIE}=short`, `x${REP_COOKIE}=${SESSION}`, `${REP_COOKIE}=${SESSION}=`]) assert.equal(of(none), null, String(none));
});

test('the page is told how a rep’s ask stands, and a browser that is no rep’s costs the agent nothing', async () => {
  // No session: answered here, and the agent is not asked.
  const idle = agent({ status: 200, body: { ok: true, pending: true, ready: true } });
  assert.deepEqual(await read(get('northwind.example', idle.ask, page)), [200, { linked: false, pending: false, ready: false }]);
  assert.equal(idle.calls.length, 0);

  // A rep's browser: the agent is asked, with the account from the address and the session from the cookie.
  const waits = agent({ status: 200, body: { ok: true, pending: true, ready: false } });
  assert.deepEqual(await read(get('northwind.example', waits.ask)), [200, { linked: true, pending: true, ready: false }]);
  assert.deepEqual(waits.calls.map((call) => [call.path, call.init.method, call.init.body]), [['/eve/v1/outreach/review', 'POST', { step: 'status', domain: 'northwind.example', session: SESSION }]]);
  assert.deepEqual((await read(get('northwind.example', agent({ status: 200, body: { ok: true, pending: true, ready: true } }).ask)))[1], { linked: true, pending: true, ready: true });
  // A session the agent no longer honours is no rep's.
  assert.deepEqual(await read(get('northwind.example', agent({ status: 401, body: { ok: false, error: 'not linked' } }).ask)), [200, { linked: false, pending: false, ready: false }]);
  // An agent that cannot be reached is a failure, never “nothing pending”.
  assert.equal((await get('northwind.example', agent(null).ask)).status, 502);
  // An address that names no domain.
  assert.equal((await get('not a domain', waits.ask)).status, 404);
  assert.equal((await get('%E0%A4%A', waits.ask)).status, 404);
  assert.equal((await get('northwind.example', waits.ask)).headers.get('cache-control'), 'no-store');
});

test('a review is asked of the agent as the rep the session is, and only by this app’s pages', async () => {
  const makes = agent({ status: 200, body: { ok: true, offer: OFFER } });
  assert.deepEqual(await read(post('northwind.example', makes.ask, { step: 'prepare' })), [200, { ok: true, offer: OFFER }]);
  assert.deepEqual(makes.calls[0].init.body, { step: 'prepare', domain: 'northwind.example', session: SESSION });
  // A channel, a person and “a new email” are passed on. Nothing else a request carries is: it cannot
  // name a rep, a session, another account, a recipient or a word of the copy.
  await post('northwind.example', makes.ask, { step: 'prepare', channel: 'linkedin', person: ' mae ', fresh: true, session: 'T'.repeat(43), rep: { userId: 'U0OTHER' }, userId: 'U0OTHER', domain: 'elsewhere.example', to: 'x@elsewhere.example', text: 'Other words.' });
  assert.deepEqual(makes.calls[1].init.body, { step: 'prepare', domain: 'northwind.example', session: SESSION, channel: 'linkedin', person: 'mae', fresh: true });
  await post('northwind.example', makes.ask, { step: 'prepare', channel: 'fax', fresh: 'yes' });
  assert.deepEqual(makes.calls[2].init.body, { step: 'prepare', domain: 'northwind.example', session: SESSION });

  // A browser that is no rep's is told how to link one. The shared deployment password got it this far
  // and approves nothing: the agent is not asked.
  const closed = agent({ status: 200, body: { ok: true, offer: OFFER } });
  for (const step of ['prepare', 'act']) assert.deepEqual(await read(post('northwind.example', closed.ask, { step, offer: OFFER.id, act: 'send', click: 'c'.repeat(36) }, page)), [401, { error: LINK_FIRST, linked: false }]);
  // Only a page of this app may ask.
  for (const headers of [{ ...linked, 'sec-fetch-site': 'cross-site' }, { ...linked, 'sec-fetch-site': 'same-site' }, { 'content-type': 'application/json', cookie: linked.cookie, origin: 'https://elsewhere.example' }])
    for (const body of [{ step: 'prepare' }, { step: 'act', offer: OFFER.id, act: 'send', click: 'c'.repeat(36) }]) assert.equal((await post('northwind.example', closed.ask, body, headers)).status, 403);
  assert.equal((await post('not a domain', closed.ask, { step: 'prepare' })).status, 404);
  assert.equal((await post('northwind.example', closed.ask, { step: 'everything' })).status, 400);
  assert.equal(closed.calls.length, 0);

  // Why there is no review, in the agent's own sentence, with the rep's sign-in link when that is it.
  const signIn = agent({ status: 409, body: { ok: false, channel: 'email', reason: 'not_connected', error: 'Your Gmail is not connected yet.', signIn: 'https://vercel.example/connect/authorize?request=abc' } });
  assert.deepEqual(await read(post('northwind.example', signIn.ask, { step: 'prepare' })), [409, { error: 'Your Gmail is not connected yet.', reason: 'not_connected', channel: 'email', signIn: 'https://vercel.example/connect/authorize?request=abc' }]);
  // Only an address a browser should open is shown as a link.
  const odd = agent({ status: 409, body: { ok: false, channel: 'email', reason: 'not_connected', error: 'Your Gmail is not connected yet.', signIn: 'javascript:alert(1)' } });
  assert.deepEqual((await read(post('northwind.example', odd.ask, { step: 'prepare' })))[1], { error: 'Your Gmail is not connected yet.', reason: 'not_connected', channel: 'email' });
  // A session that has ended, and an agent that cannot be reached.
  assert.deepEqual(await read(post('northwind.example', agent({ status: 401, body: { ok: false, error: 'not linked' } }).ask, { step: 'prepare' })), [401, { error: LINK_FIRST, linked: false }]);
  const [status, body] = await read(post('northwind.example', agent(null).ask, { step: 'prepare' }));
  assert.equal(status, 502);
  assert.match(body.error, /research agent is not answering/);
});

test('a press is carried to the agent with the id the page made for it, and its answer is shown as given', async () => {
  const click = '0b9d7c1e-4a53-4f0e-9b61-2f6f2a7f3c11';
  const sent = { ...OFFER, state: 'sent', act: 'send', acts: [] };
  const sends = agent({ status: 200, body: { ok: true, kind: 'done', offer: sent } });
  assert.deepEqual(await read(post('northwind.example', sends.ask, { step: 'act', offer: OFFER.id, act: 'send', click })), [200, { ok: true, kind: 'done', offer: sent }]);
  // The session is the cookie's. The press names the review, the button and its own id, and nothing else.
  assert.deepEqual(sends.calls.map((call) => [call.path, call.init.body]), [['/eve/v1/outreach/review', { step: 'act', session: SESSION, offer: OFFER.id, act: 'send', click }]]);
  await post('northwind.example', sends.ask, { step: 'act', offer: OFFER.id, act: 'send', click, session: 'T'.repeat(43), userId: 'U0OTHER', to: 'x@elsewhere.example', text: 'Other words.' });
  assert.deepEqual(sends.calls[1].init.body, { step: 'act', session: SESSION, offer: OFFER.id, act: 'send', click });
  // A press that names no review, no button or no id is not sent on: it could not be told from its repeat.
  for (const body of [{ step: 'act', act: 'send', click }, { step: 'act', offer: OFFER.id, click }, { step: 'act', offer: OFFER.id, act: 'send' }, { step: 'act', offer: 7, act: 'send', click }]) assert.equal((await post('northwind.example', sends.ask, body)).status, 400);
  assert.equal(sends.calls.length, 2);

  // What the agent answers is what the page shows: a refusal with its reason, and a sign-in link.
  const refused = agent({ status: 200, body: { ok: true, kind: 'closed', why: 'This exact email was already sent to Mae Jemison. Nothing was sent again.' } });
  assert.deepEqual(await read(post('northwind.example', refused.ask, { step: 'act', offer: OFFER.id, act: 'send', click })), [200, { ok: true, kind: 'closed', why: 'This exact email was already sent to Mae Jemison. Nothing was sent again.' }]);
  const signIn = agent({ status: 200, body: { ok: true, kind: 'signin', offer: OFFER, why: 'Your Gmail has to be connected first.', signIn: 'https://vercel.example/connect/authorize?request=abc' } });
  assert.deepEqual((await read(post('northwind.example', signIn.ask, { step: 'act', offer: OFFER.id, act: 'send', click })))[1], { ok: true, kind: 'signin', offer: OFFER, why: 'Your Gmail has to be connected first.', signIn: 'https://vercel.example/connect/authorize?request=abc' });
  // No answer is never read as sent.
  for (const silent of [agent(null), agent({ status: 502, body: null }), agent({ status: 200, body: { ok: true } })]) assert.equal((await post('northwind.example', silent.ask, { step: 'act', offer: OFFER.id, act: 'send', click })).status, 502);
});

test('the review says who it goes to and from, names each press, and says how one ended as it is known', () => {
  assert.deepEqual([reviewHeading(OFFER), reviewSender(OFFER), reviewOutcome(OFFER)], ['Email to Mae Jemison', 'rep@cognition.example', null]);
  assert.deepEqual([reviewHeading({ ...OFFER, reply: { subject: 'Java 8' } }), reviewSender({ ...OFFER, signed: true })], ['Reply to Mae Jemison', 'rep@cognition.example, with your Gmail signature']);
  const note = { ...OFFER, channel: 'linkedin', kind: 'note', from: 'Rep Example', subject: undefined, relation: 'not_connected', acts: ['invite', 'discard'] };
  // A note is a note and a message is a message, whoever is connected with whom: the heading is of the
  // kind the review is of, and never worked out from how the two stand.
  const message = { ...note, kind: 'message', relation: 'connected', acts: ['message', 'discard'] };
  assert.deepEqual([reviewHeading(note), reviewSender(note), reviewHeading(message), reviewHeading({ ...note, relation: 'connected' }), reviewHeading({ ...message, relation: 'not_connected' }), reviewHeading({ ...note, kind: 'connect' }), reviewSender({ ...note, kind: 'connect' })], ['LinkedIn note to Mae Jemison', 'Rep Example on LinkedIn', 'LinkedIn message to Mae Jemison', 'LinkedIn note to Mae Jemison', 'LinkedIn message to Mae Jemison', 'Connection request to Mae Jemison', 'Rep Example on LinkedIn, with no note']);
  // Where the one it is cannot go, the agent offers no press that sends it, and the page says why.
  assert.deepEqual(
    [reviewStopped(note), reviewStopped(message), reviewStopped(OFFER), reviewStopped({ ...note, relation: 'connected', acts: ['discard'] }), reviewStopped({ ...note, relation: 'pending', acts: ['discard'] }), reviewStopped({ ...message, relation: 'not_connected', acts: ['discard'] }), reviewStopped({ ...message, relation: 'pending', acts: ['discard'] }), reviewStopped({ ...note, kind: 'connect', relation: 'connected', acts: ['discard'] })],
    [null, null, null, 'You are already connected with them, so an invitation cannot go.', 'Your invitation to them is waiting for their answer, so another cannot go.', 'You are not connected with them yet, so a message cannot go.', 'Your invitation to them is waiting for their answer, so a message cannot go yet.', null],
  );
  // The press that sends leads. Where sending is off, saving the draft does.
  assert.deepEqual([leadAct(OFFER), leadAct({ ...OFFER, acts: ['save', 'discard'] }), leadAct(note), leadAct({ ...OFFER, acts: [] })], ['send', 'save', 'invite', undefined]);
  assert.deepEqual(['send', 'save', 'fresh', 'discard'].map((act) => actLabel(act as any, OFFER)), ['Send email', 'Save as Gmail draft', 'New email instead', 'Discard']);
  assert.deepEqual([actLabel('send', { ...OFFER, reply: { subject: 'Java 8' } }), actLabel('invite', note), actLabel('message', message), leadAct(message)], ['Send reply', 'Send invite', 'Send message', 'message']);
  // Sent, saved and not confirmed are three different things, and a review that is closed sends nothing.
  assert.equal(reviewOutcome({ ...OFFER, state: 'sent', act: 'send' }), 'Email sent to Mae Jemison, from rep@cognition.example.');
  assert.equal(reviewOutcome({ ...note, state: 'sent', act: 'invite' }), 'Invite sent to Mae Jemison, from Rep Example on LinkedIn.');
  assert.equal(reviewOutcome({ ...OFFER, state: 'saved', act: 'save' }), 'Saved to your Gmail drafts in rep@cognition.example. Nothing was sent.');
  assert.equal(reviewOutcome({ ...OFFER, state: 'unconfirmed', act: 'send' }), 'Gmail did not confirm the email to Mae Jemison. Check Sent in Gmail before you write to them again. It is not sent again from here.');
  assert.equal(reviewOutcome({ ...OFFER, state: 'working', act: 'send' }), 'Sending the email to Mae Jemison…');
  assert.equal(reviewOutcome({ ...OFFER, state: 'closed' }), 'This review is closed. Nothing more is sent from it.');
});

test('the combined request, the link and the review are wired through the session and nothing a page could set', () => {
  const source = (...parts: string[]) => readFileSync(resolve(import.meta.dirname, '..', ...parts), 'utf8');
  const actions = source('app', 'actions.ts');
  // “Research and draft” is the pressed button's own value, and it asks the agent with the browser's
  // session, read from the cookie. Without one nothing is started.
  const form = source('components', 'live-client.tsx');
  assert.match(form, /<button className="btn" name="outreach" value="1" disabled=\{pending\} aria-label="Research and draft outreach"/);
  assert.match(actions, /const drafts = formData\.get\('outreach'\) === '1' && formData\.get\('intent'\) !== 'refresh';/);
  assert.match(actions, /const session = drafts \? \(await cookies\(\)\)\.get\(REP_COOKIE\)\?\.value : undefined;\n  if \(drafts && \(!session \|\| !SESSION_SHAPE\.test\(session\)\)\) return \{ error: LINK_FIRST, domain: typed \};/);
  assert.match(actions, /body: drafts \? \{ domain, outreach: true, session \} : \{ domain \}/);
  assert.ok(actions.indexOf('return { error: LINK_FIRST, domain: typed }') < actions.indexOf("askAgent('/eve/v1/research'"));
  assert.doesNotMatch(actions, /formData\.get\('(session|rep|user|userId)'\)/);
  // The session is kept where no script can read it. The mark beside it holds no secret.
  assert.match(actions, /jar\.set\(REP_COOKIE, session, \{ \.\.\.kept, httpOnly: true \}\);/);
  assert.match(actions, /const kept = \{ path: '\/', sameSite: 'lax' as const, secure: deployed\(\), maxAge: REP_MAX_AGE \};/);
  assert.match(actions, /jar\.set\(REP_MARK, '1', kept\);/);
  // The link's code is taken from behind the `#`, out of the address, and posted in a form.
  const client = source('components', 'review-client.tsx');
  assert.match(client, /const found = \/\^#code=\(\.\+\)\$\/\.exec\(window\.location\.hash\)\?\.\[1\] \?\? '';/);
  assert.match(client, /window\.history\.replaceState\(null, '', window\.location\.pathname \+ window\.location\.search\);/);
  assert.match(client, /<input type="hidden" name="code" value=\{code\} \/>/);
  // The page's script knows the mark and never the session, and names no rep in anything it sends.
  assert.doesNotMatch(client, /REP_COOKIE|userId|teamId/);
  assert.match(client, /body: JSON\.stringify\(\{ step: 'act', offer: mine\.offer, act: mine\.act, click: mine\.click \}\)/);
  // A press tried again after no answer carries the id it had, so it is the same press to the agent.
  assert.match(client, /const mine = held\.current\?\.offer === offer\.id && held\.current\.act === act \? held\.current : \{ offer: offer\.id, act, click: crypto\.randomUUID\(\) \};/);
  // The review opens by itself once the rep's drafts are ready, on a researched account's page.
  assert.match(client, /if \(body\?\.pending && body\.ready\) \{\n        opened\.current = true;\n        return void prepare\(\{\}\);\n      \}/);
  assert.match(source('components', 'shell.tsx'), /\{m\?\.live && !m\.live\.unavailable && <SendReview href=\{m\.base \+ '\/review'\} active=\{m\.live\.active\} \/>\}/);
  // It takes focus itself and puts it on no button, so a key pressed as it opens sends nothing.
  assert.doesNotMatch(client, /autoFocus/);
  // The route reads the session from the cookie and from nothing else in the request.
  const route = source('lib', 'review.ts');
  assert.equal(route.match(/\bsessionOf\(request\)/g)!.length, 2);
  assert.doesNotMatch(route, /body\??\.(session|rep|userId|teamId)\b/);
});
