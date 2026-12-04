// Gmail, UniPile and Vercel Connect, as this server asks them, against a stand-in for each: every request
// is answered by a function here and recorded. Nothing reaches Google, UniPile, LinkedIn or Vercel.
//
// What is held: which address each request goes to and what it carries, that a write is one request and
// is never repeated, that only a confirmed answer is read as written, and that a rep's mailbox and
// LinkedIn account are reached as that rep and verified before they are used.
import test from 'node:test';
import assert from 'node:assert/strict';

for (const name of ['VERCEL', 'GMAIL_CONNECTOR', 'GMAIL_SEND_ENABLED', 'LINKEDIN_SEND_ENABLED', 'LINKEDIN_ACCOUNTS', 'UNIPILE_API_KEY', 'OUTREACH_SENDER_DOMAINS', 'OUTREACH_SANDBOX_EMAIL', 'OUTREACH_SANDBOX_LINKEDIN']) delete process.env[name];

const { GMAIL_SCOPES, bodies, gmailClient, isAddress, mimeOf, plainOf, usableSignature } = await import('../lib/gmail.ts');
const { isAccountId, linkedinPost, linkedinSlug, postUrl, profileUrl, sameName, unipileClient, unipileConfig } = await import('../lib/unipile.ts');
const { gmailSignIn, linkedinSeat, mailboxOf, outreachSettings, subjectOf } = await import('../lib/outreach-accounts.ts');

// A stand-in for fetch: `answer` is given each request and returns the JSON to answer with, a
// [status, JSON] pair, or throws.
function recorder(answer) {
  const requests = [];
  const http = async (url, init = {}) => {
    const request = { url: String(url), method: init.method ?? 'GET', headers: Object.fromEntries(Object.entries(init.headers ?? {}).map(([name, value]) => [name.toLowerCase(), value])), body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined, redirect: init.redirect };
    requests.push(request);
    const result = await answer(request);
    const [status, body] = Array.isArray(result) ? result : [200, result];
    return Response.json(body ?? {}, { status });
  };
  return { http, requests, writes: () => requests.filter((request) => request.method === 'POST') };
}
// The two alternatives of a message, decoded.
const parts = (mime) => [...mime.matchAll(/Content-Type: (text\/\w+); charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([\s\S]*?)\r\n--/g)].map((match) => [match[1], Buffer.from(match[2].replace(/\r\n/g, ''), 'base64').toString('utf8')]);
const head = (mime) => mime.slice(0, mime.indexOf('\r\n\r\n'));

test('a message is one sender, one recipient, one subject and the reviewed text, with the mailbox’s signature under it', () => {
  const text = 'Ada, your blog says every Java 8 service retires by June 30.\n\nWorth 20 minutes?';
  const mime = mimeOf({ from: 'rep@cognition.example', to: 'ada@example.com', subject: 'Java 8 retirement by June 30', text });
  assert.match(head(mime), /^From: rep@cognition\.example\r\nTo: ada@example\.com\r\nSubject: Java 8 retirement by June 30\r\nMIME-Version: 1\.0\r\nContent-Type: multipart\/alternative; boundary="outreach-[a-f0-9]{32}"$/);
  assert.deepEqual(parts(mime), [['text/plain', text], ['text/html', '<div dir="ltr">Ada, your blog says every Java 8 service retires by June 30.<br><br>Worth 20 minutes?</div>']]);
  // The same message is the same bytes, so a test of what was sent can compare them.
  assert.equal(mime, mimeOf({ from: 'rep@cognition.example', to: 'ada@example.com', subject: 'Java 8 retirement by June 30', text }));

  // The signature is the mailbox's own, as Gmail saved it, under the text in both alternatives. Markup in
  // the copy is shown as written.
  const signature = '<div>Rep Example</div><div>Cognition &amp; Devin<br>+1 555 0100</div>';
  const signed = parts(mimeOf({ from: 'rep@cognition.example', to: 'ada@example.com', subject: 'Hello', text: 'A <b>plain</b> note & more.', signature }));
  assert.equal(signed[0][1], 'A <b>plain</b> note & more.\n\nRep Example\nCognition & Devin\n+1 555 0100');
  assert.equal(signed[1][1], `<div dir="ltr">A &lt;b&gt;plain&lt;/b&gt; note &amp; more.</div><br><div class="gmail_signature" data-smartmail="gmail_signature">${signature}</div>`);
  assert.equal(plainOf('<p>One &amp;lt; two</p><style>p{color:red}</style><p>Three&nbsp;four</p>'), 'One &lt; two\nThree four');
  // A signature that embeds an attachment cannot be rebuilt, so the message goes without one.
  assert.equal(usableSignature('<img src="cid:logo">Rep'), '');
  assert.deepEqual([usableSignature(undefined), usableSignature('  <b>Rep</b> ')], ['', '<b>Rep</b>']);
  assert.deepEqual(bodies('Hello', '<img src="cid:logo">Rep'), { text: 'Hello', html: '<div dir="ltr">Hello</div>' });

  // A reply goes under one message, with the references that message carried.
  const reply = head(mimeOf({ from: 'rep@cognition.example', to: 'ada@example.com', subject: 'Re: Platform plans', text, reply: { messageId: '<m2@mail.example>', references: '<m0@mail.example> <m1@mail.example>\r\n <m2@mail.example> junk' } }));
  assert.match(reply, /\r\nIn-Reply-To: <m2@mail\.example>\r\nReferences: <m0@mail\.example>\r\n <m1@mail\.example>\r\n <m2@mail\.example>\r\nContent-Type: /);
  // A subject outside ASCII is encoded, never sent raw.
  const encoded = head(mimeOf({ from: 'rep@cognition.example', to: 'ada@example.com', subject: 'Itaú’s migration', text }));
  assert.match(encoded, /\r\nSubject: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=\r\n/);
  assert.equal(Buffer.from(/=\?UTF-8\?B\?([^?]+)\?=/.exec(encoded)[1], 'base64').toString('utf8'), 'Itaú’s migration');

  // Nothing that could add a header or a second recipient is built at all.
  for (const bad of [{ to: 'Ada <ada@example.com>' }, { to: 'ada@example.com, eve@example.com' }, { to: 'ada@example.com\r\nBcc: eve@example.com' }, { from: 'rep' }, { subject: 'Hello\r\nBcc: eve@example.com' }, { subject: '  ' }, { text: '   ' }, { reply: { messageId: 'not-an-id' } }])
    assert.throws(() => mimeOf({ from: 'rep@cognition.example', to: 'ada@example.com', subject: 'Hello', text, ...bad }), JSON.stringify(bad));
  assert.deepEqual(['ada@example.com', 'Ada <ada@example.com>', 'ada@example', 'a b@example.com', undefined].map(isAddress), [true, false, false, false, false]);
  assert.deepEqual(GMAIL_SCOPES, ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.compose']);
});

test('Gmail is read as the mailbox it is, and a write is one request that is read as written only when Gmail says so', async () => {
  const API = 'https://gmail.googleapis.com/gmail/v1/users/me/';
  const sentMessage = (id, headers, extra = {}) => ({ id, threadId: 'thread-1', labelIds: ['SENT'], internalDate: String(Date.UTC(2026, 11, 3, 10)), payload: { headers: Object.entries(headers).map(([name, value]) => ({ name, value })) }, ...extra });
  let thread = { id: 'thread-1', messages: [sentMessage('m1', { Subject: 'Platform plans', 'Message-ID': '<m1@mail.example>' }), sentMessage('m2', { subject: 'RE: Fwd: Platform plans', 'Message-Id': '<m2@mail.example>', References: '<m0@mail.example>\r\n <m1@mail.example>' }), sentMessage('d1', { Subject: 'Re: Platform plans' }, { labelIds: ['DRAFT'] })] };
  let found = { threads: [{ id: 'thread-1' }] };
  const gmail = recorder((request) => {
    const path = request.url.slice(API.length).split('?')[0];
    if (path === 'profile') return { emailAddress: 'Rep@Cognition.Example' };
    if (path.startsWith('settings/sendAs/')) return { sendAsEmail: 'rep@cognition.example', signature: '<div>Rep Example</div>' };
    if (path === 'threads') return found;
    if (path === 'threads/thread-1') return thread;
    return [404, { error: { message: 'Not found' } }];
  });
  const client = gmailClient('token-for-test', gmail.http);
  assert.equal(await client.address(), 'rep@cognition.example');
  assert.equal(await client.signature('rep@cognition.example'), '<div>Rep Example</div>');
  // Every request is to Gmail's own address, as that mailbox, and follows no redirect.
  for (const request of gmail.requests) assert.deepEqual([request.url.startsWith(API), request.headers.authorization, request.redirect], [true, 'Bearer token-for-test', 'error']);
  assert.equal(new URL(gmail.requests[1].url).pathname, '/gmail/v1/users/me/settings/sendAs/rep%40cognition.example');

  // The newest conversation with the address, and the last message in it that someone sent: an unsent
  // draft in the conversation is not a message to reply to.
  const latest = await client.latestThread('ada@example.com');
  assert.deepEqual(latest, { id: 'thread-1', subject: 'Platform plans', messageId: '<m2@mail.example>', references: '<m0@mail.example> <m1@mail.example>', at: '2026-12-03T10:00:00.000Z' });
  const [list, read] = gmail.requests.slice(-2).map((request) => new URL(request.url));
  assert.deepEqual([list.searchParams.get('q'), list.searchParams.get('maxResults')], ['(from:ada@example.com OR to:ada@example.com OR cc:ada@example.com) -in:draft -in:chats', '1']);
  assert.deepEqual([read.pathname, read.searchParams.get('format'), read.searchParams.getAll('metadataHeaders')], ['/gmail/v1/users/me/threads/thread-1', 'metadata', ['Subject', 'Message-ID', 'References']]);
  // No conversation, one that is only a draft, or one whose last message has no id to reply under.
  found = { resultSizeEstimate: 0 };
  assert.equal(await client.latestThread('ada@example.com'), null);
  found = { threads: [{ id: 'thread-1' }] };
  thread = { id: 'thread-1', messages: [thread.messages[2]] };
  assert.equal(await client.latestThread('ada@example.com'), null);
  thread = { id: 'thread-1', messages: [sentMessage('m3', { Subject: 'No id' })] };
  assert.equal(await client.latestThread('ada@example.com'), null);
  await assert.rejects(client.latestThread('Ada <ada@example.com>'), /Not a plain email address/);
  // A read that Gmail refuses says so with its status, and never the token.
  const refusing = gmailClient('token-for-test', recorder(() => [403, { error: { message: 'Insufficient permission for token-for-test' } }]).http);
  await assert.rejects(refusing.address(), (error) => error.status === 403 && /Gmail 403: Insufficient permission for \[redacted\]/.test(error.message));

  // The two writes.
  const mime = mimeOf({ from: 'rep@cognition.example', to: 'ada@example.com', subject: 'Hello', text: 'Hello Ada.' });
  const ok = recorder((request) => (request.url.endsWith('/drafts') ? { id: 'draft-1', message: { id: 'm9', threadId: 'thread-1' } } : { id: 'sent-1', threadId: 'thread-1', labelIds: ['SENT'] }));
  const writer = gmailClient('token-for-test', ok.http);
  assert.deepEqual(await writer.send(mime, 'thread-1'), { ok: true, id: 'sent-1', threadId: 'thread-1' });
  assert.deepEqual(await writer.saveDraft(mime), { ok: true, id: 'draft-1', threadId: 'thread-1' });
  assert.deepEqual(ok.requests.map((request) => [request.method, request.url, Object.keys(request.body)]), [['POST', API + 'messages/send', ['raw', 'threadId']], ['POST', API + 'drafts', ['message']]]);
  assert.equal(Buffer.from(ok.requests[0].body.raw, 'base64url').toString('utf8'), mime);
  assert.deepEqual([ok.requests[0].body.threadId, Buffer.from(ok.requests[1].body.message.raw, 'base64url').toString('utf8'), ok.requests[1].body.message.threadId], ['thread-1', mime, undefined]);
  // What Gmail answers, and what is known from it. Whatever the answer, one request was made.
  for (const [answer, outcome] of [
    [() => [403, { error: { message: 'Daily user sending limit exceeded.' } }], { ok: false, outcome: 'refused', detail: 'Daily user sending limit exceeded.' }],
    [() => [400, {}], { ok: false, outcome: 'refused', detail: 'Gmail answered 400.' }],
    [() => [429, { error: { message: 'Rate limit' } }], { ok: false, outcome: 'refused', detail: 'Rate limit' }],
    [() => [401, { error: { message: 'Invalid credentials' } }], { ok: false, outcome: 'signin', detail: 'Gmail did not accept the sign-in.' }],
    [() => [503, { error: { message: 'Backend error' } }], { ok: false, outcome: 'unknown', detail: 'Gmail answered 503.' }],
    [() => [200, { labelIds: ['SENT'] }], { ok: false, outcome: 'unknown', detail: 'Gmail answered without an id.' }],
    [() => Promise.reject(new Error('socket hang up')), { ok: false, outcome: 'unknown', detail: 'Gmail did not answer.' }],
  ]) {
    const once = recorder(answer);
    assert.deepEqual(await gmailClient('token-for-test', once.http).send(mime), outcome);
    assert.equal(once.requests.length, 1);
  }
});

test('a LinkedIn profile is named by its address, and nothing else on LinkedIn names anyone', () => {
  for (const [url, slug] of [
    ['https://www.linkedin.com/in/ada-lovelace', 'ada-lovelace'],
    ['https://linkedin.com/in/ada-lovelace/', 'ada-lovelace'],
    ['http://uk.linkedin.com/in/Ada_Lovelace-1815?trk=x', 'Ada_Lovelace-1815'],
    ['https://www.linkedin.com/in/ren%C3%A9e-d', 'renée-d'],
  ])
    assert.equal(linkedinSlug(url), slug, url);
  for (const url of ['https://www.linkedin.com/company/example', 'https://www.linkedin.com/in/ada/details/experience', 'https://www.linkedin.com/in/', 'https://www.linkedin.com/in/me', 'https://linkedin.com.evil.example/in/ada-lovelace', 'https://evil.example/in/ada-lovelace', 'https://user:pass@www.linkedin.com/in/ada-lovelace', 'javascript:alert(1)', 'ada-lovelace', '', undefined, 7]) assert.equal(linkedinSlug(url), null, String(url));
  assert.equal(profileUrl('renée-d'), 'https://www.linkedin.com/in/ren%C3%A9e-d');
  assert.equal(linkedinSlug(profileUrl('renée-d')), 'renée-d');
  assert.deepEqual(['acc_rep00001', 'acc_', 'rep00001', 'acc_rep/../x', undefined].map(isAccountId), [true, false, false, false, false]);
  assert.deepEqual([sameName('  Rep   Example ', 'rep example'), sameName('Rep Example', 'Rep Sample'), sameName('', '')], [true, false, true]);
  assert.deepEqual([unipileConfig({}), unipileConfig({ UNIPILE_API_KEY: '  ' }), unipileConfig({ UNIPILE_API_KEY: ' key ' })], [null, null, { key: 'key' }]);

  // A link names a post only when it is the address of one LinkedIn post, or of one comment on that post.
  const ACTIVITY = '7300000000000000001';
  const FEED = `https://www.linkedin.com/feed/update/urn:li:activity:${ACTIVITY}/`;
  const commentOf = (post, comment) => '?commentUrn=' + encodeURIComponent(`urn:li:comment:(activity:${post},${comment})`);
  for (const [url, target] of [
    [FEED, { activity: ACTIVITY }],
    [`https://www.linkedin.com/posts/ada-lovelace_retiring-java-8-activity-${ACTIVITY}-AbCd`, { activity: ACTIVITY }],
    [FEED + commentOf(ACTIVITY, '7300000000000000002'), { activity: ACTIVITY, comment: '7300000000000000002' }],
  ])
    assert.deepEqual(linkedinPost(url), target, url);
  for (const url of [
    // Another site, a look-alike host, an address with a sign-in in it, and what is not an address.
    'https://evil.example/feed/update/urn:li:activity:' + ACTIVITY + '/',
    'https://linkedin.com.evil.example/feed/update/urn:li:activity:' + ACTIVITY + '/',
    'https://user:pass@www.linkedin.com/feed/update/urn:li:activity:' + ACTIVITY + '/',
    'javascript:alert(1)',
    '',
    undefined,
    // A page on LinkedIn that is not one post.
    'https://www.linkedin.com/feed/',
    'https://www.linkedin.com/in/ada-lovelace',
    'https://www.linkedin.com/feed/update/urn:li:activity:12/',
    // A comment of another post, a comment named some other way, and a reply inside a comment's replies.
    FEED + commentOf('7300000000000000005', '7300000000000000002'),
    FEED + '?dashCommentUrn=x',
    FEED + commentOf(ACTIVITY, '7300000000000000002') + '&replyUrn=x',
  ])
    assert.equal(linkedinPost(url), null, String(url));
  for (const target of [{ activity: ACTIVITY }, { activity: ACTIVITY, comment: '7300000000000000002' }]) assert.deepEqual(linkedinPost(postUrl(target)), target);
});

test('UniPile is asked as one account, a member is confirmed before any write, and a write is one request', async () => {
  const API = 'https://api.unipile.com/v2/';
  const ACCOUNT = 'acc_rep00001';
  const NOTE = 'Ada, your post on retiring every Java 8 service stood out. Would value connecting.';
  const profile = (specifics = {}, over = {}) => ({ object: 'UserProfile', id: 'ACoAAA_ada-1', type: 'individual', public_identifier: 'Ada-Lovelace', display_name: 'Ada Lovelace', specifics, ...over });
  // What UniPile holds, changed by each case below.
  const world = { account: { object: 'Account', id: ACCOUNT, provider: 'linkedin', status: 'running', is_locked: false, name: 'Rep Example', user_id: 'ACoAAA_rep' }, member: profile({ network_distance: 'SECOND_DEGREE' }), chats: [], write: (path) => (path.endsWith('/relation-requests') ? [201, { object: 'RelationRequest', type: 'sent', id: 'invite-1' }] : path.endsWith('/chats/send') ? { object: 'ChatStarted', chat_id: 'chat-new', message_id: 'message-1' } : { object: 'MessageSent', message_id: ['message-2'] }) };
  const unipile = recorder((request) => {
    const path = request.url.slice(API.length);
    if (request.method === 'POST') return world.write(path);
    if (path === 'accounts/' + ACCOUNT) return world.account;
    if (path === ACCOUNT + '/users/me') return { object: 'UserProfile', id: 'ACoAAA_rep', public_identifier: 'rep-example', display_name: 'Rep Example' };
    if (path === ACCOUNT + '/users/ada-lovelace') return world.member;
    if (path === ACCOUNT + '/users/ACoAAA_ada-1/chat') return { object: 'ChatLookup', data: world.chats };
    return [404, { title: 'Not found' }];
  });
  const client = unipileClient({ key: 'service-key-for-test' }, unipile.http);
  const fresh = () => (unipile.requests.length = 0);

  // The account: that id, LinkedIn, working, not locked. And whose it is.
  assert.deepEqual(await client.account(ACCOUNT), { id: ACCOUNT, name: 'Rep Example', owner: 'ACoAAA_rep' });
  assert.deepEqual(await client.owner(ACCOUNT), { name: 'Rep Example', slug: 'rep-example', providerId: 'ACoAAA_rep' });
  for (const request of unipile.requests) assert.deepEqual([request.url.startsWith(API), request.headers['x-api-key'], request.redirect, request.method], [true, 'service-key-for-test', 'error', 'GET']);
  for (const [change, said] of [[{ provider: 'google' }, /not a LinkedIn account/], [{ status: 'disconnected' }, /not working in UniPile/], [{ status: 'errored' }, /not working in UniPile/], [{ is_locked: true }, /not working in UniPile/], [{ id: 'acc_other0001' }, /another account/], [{ object: 'Error' }, /another account/]]) {
    const held = world.account;
    world.account = { ...held, ...change };
    await assert.rejects(client.account(ACCOUNT), said);
    world.account = held;
  }
  await assert.rejects(client.account('acc_rep/../x'), /Not a UniPile account id/);
  await assert.rejects(client.account('acc_unknown0001'), (error) => error.status === 404);

  // The member a profile names: the provider's own id for them, the name LinkedIn shows, and how the
  // account stands to them. Only when UniPile's answer is that profile.
  assert.deepEqual(await client.member(ACCOUNT, 'ada-lovelace'), { providerId: 'ACoAAA_ada-1', name: 'Ada Lovelace', relation: 'not_connected' });
  // How they stand is read from LinkedIn's own two fields. A first-degree member is connected, an
  // invitation they have not answered is pending whatever the distance, and a member LinkedIn gives no
  // distance for is unknown: never read as connected.
  const stands = async (specifics) => (await unipileClient({ key: 'k' }, recorder(() => profile(specifics)).http).member(ACCOUNT, 'ada-lovelace')).relation;
  for (const [specifics, expected] of [
    [{ network_distance: 'FIRST_DEGREE' }, 'connected'],
    [{ network_distance: 'FIRST_DEGREE', relation_request_status: 'PENDING' }, 'connected'],
    [{ network_distance: 'THIRD_DEGREE', relation_request_status: 'PENDING' }, 'pending'],
    [{ network_distance: 'OUT_OF_NETWORK' }, 'not_connected'],
    [{ network_distance: 'OUT_OF_NETWORK', relation_request_status: 'WITHDRAWN' }, 'not_connected'],
    [{ network_distance: 'SELF' }, 'self'],
    [{}, 'unknown'],
    [{ network_distance: 'DISTANCE_9' }, 'unknown'],
    [{ relation_request_status: 'IGNORED' }, 'unknown'],
  ]) {
    assert.equal(await stands(specifics), expected, JSON.stringify(specifics));
  }
  for (const wrong of [profile({}, { public_identifier: 'someone-else' }), profile({}, { public_identifier: undefined }), profile({}, { id: '' }), profile({}, { id: 7 }), profile({}, { id: 'x'.repeat(1200) }), profile({}, { object: 'User' })]) await assert.rejects(unipileClient({ key: 'k' }, recorder(() => wrong).http).member(ACCOUNT, 'ada-lovelace'), /did not (identify|confirm)/);
  // UniPile's id for a member is taken as it reads, and is never part of an address: it is encoded into
  // the one place in a path it names, and goes in a body as it is.
  const odd = recorder((request) => (request.method === 'POST' ? { object: 'ChatStarted', chat_id: 'chat-new', message_id: 'message-9' } : request.url.endsWith('/users/ada-lovelace') ? profile({ network_distance: 'FIRST_DEGREE' }, { id: 'a/b?c=1#d' }) : { object: 'ChatLookup', data: [] }));
  assert.deepEqual(await unipileClient({ key: 'k' }, odd.http).message(ACCOUNT, 'ada-lovelace', NOTE), { ok: true, id: 'message-9' });
  assert.deepEqual(odd.requests.map((request) => [request.method, request.url.slice(API.length), request.body]), [['GET', ACCOUNT + '/users/ada-lovelace', undefined], ['GET', ACCOUNT + '/users/a%2Fb%3Fc%3D1%23d/chat', undefined], ['POST', ACCOUNT + '/chats/send', { text: NOTE, users_ids: 'a/b?c=1#d' }]]);

  // An invite: the member is looked up, then one request carries their id and the note.
  fresh();
  assert.deepEqual(await client.invite(ACCOUNT, 'ada-lovelace', NOTE), { ok: true, id: 'invite-1' });
  assert.deepEqual(unipile.requests.map((request) => [request.method, request.url.slice(API.length), request.body]), [['GET', ACCOUNT + '/users/ada-lovelace', undefined], ['POST', ACCOUNT + '/users/me/relation-requests', { user_id: 'ACoAAA_ada-1', message: NOTE }]]);
  assert.deepEqual([unipile.requests[1].headers['content-type'], unipile.requests[1].headers['x-api-key']], ['application/json', 'service-key-for-test']);
  // An invite with no note: the request names the member and carries no message at all, not an empty one.
  for (const none of [undefined, '', '   ']) {
    fresh();
    assert.deepEqual(await client.invite(ACCOUNT, 'ada-lovelace', none), { ok: true, id: 'invite-1' });
    assert.deepEqual(unipile.writes().map((request) => [request.url.slice(API.length), request.body, Object.keys(request.body)]), [[ACCOUNT + '/users/me/relation-requests', { user_id: 'ACoAAA_ada-1' }, ['user_id']]]);
    assert.equal(unipile.requests.at(-1).method, 'POST');
  }
  // Already connected, an invite already pending, the account's own profile, or a member UniPile could
  // not confirm: nothing is written.
  for (const [member, said] of [[profile({ network_distance: 'FIRST_DEGREE' }), /already connected with them/], [profile({ network_distance: 'SECOND_DEGREE', relation_request_status: 'PENDING' }), /already pending/], [profile({ network_distance: 'SELF' }), /the account’s own/], [profile({}, { public_identifier: 'someone-else' }), /did not confirm/], [[404, { title: 'Not found' }], /UniPile 404/]]) {
    fresh();
    world.member = member;
    const refused = await client.invite(ACCOUNT, 'ada-lovelace', NOTE);
    assert.deepEqual([refused.ok, refused.outcome, said.test(refused.detail), unipile.writes().length], [false, 'refused', true, 0]);
  }
  world.member = profile({ network_distance: 'SECOND_DEGREE' });
  // What UniPile answers to the write, and what is known from it. One request each.
  const sent = world.write;
  for (const [answer, outcome] of [
    [() => [422, { type: 'errors/invalid_parameters', detail: 'The note is too long for service-key-for-test.' }], { ok: false, outcome: 'refused', detail: 'The note is too long for [redacted].' }],
    [() => [429, {}], { ok: false, outcome: 'refused', detail: 'UniPile answered 429.' }],
    [() => [500, { title: 'Server error' }], { ok: false, outcome: 'unknown', detail: 'UniPile answered 500.' }],
    [() => [201, { ok: true }], { ok: false, outcome: 'unknown', detail: 'UniPile answered without confirming it.' }],
    [() => [201, { object: 'RelationRequest', type: 'received', id: 'invite-2' }], { ok: false, outcome: 'unknown', detail: 'UniPile answered without confirming it.' }],
    [() => Promise.reject(new Error('socket hang up')), { ok: false, outcome: 'unknown', detail: 'UniPile did not answer.' }],
  ]) {
    fresh();
    world.write = answer;
    assert.deepEqual(await client.invite(ACCOUNT, 'ada-lovelace', NOTE), outcome);
    assert.equal(unipile.writes().length, 1);
  }
  world.write = sent;

  // A message goes only to a first-degree connection: into the conversation the two already have, or as
  // the first message of a new one.
  fresh();
  assert.deepEqual([(await client.message(ACCOUNT, 'ada-lovelace', NOTE)).outcome, unipile.requests.length], ['refused', 1]);
  world.member = profile({ network_distance: 'FIRST_DEGREE' });
  fresh();
  assert.deepEqual(await client.message(ACCOUNT, 'ada-lovelace', NOTE), { ok: true, id: 'message-1' });
  assert.deepEqual(unipile.requests.map((request) => [request.method, request.url.slice(API.length), request.body]), [['GET', ACCOUNT + '/users/ada-lovelace', undefined], ['GET', ACCOUNT + '/users/ACoAAA_ada-1/chat', undefined], ['POST', ACCOUNT + '/chats/send', { text: NOTE, users_ids: 'ACoAAA_ada-1' }]]);
  world.chats = [{ chat_id: 'chat-7', has_history: true }];
  fresh();
  assert.deepEqual(await client.message(ACCOUNT, 'ada-lovelace', NOTE), { ok: true, id: 'message-2' });
  assert.deepEqual([unipile.requests.at(-1).url.slice(API.length), unipile.requests.at(-1).body], [ACCOUNT + '/chats/chat-7/messages/send', { text: NOTE }]);
  // Several conversations: the one that holds the history, and otherwise none.
  world.chats = [{ chat_id: 'chat-empty' }, { chat_id: 'chat-7', has_history: true }];
  fresh();
  assert.equal((await client.message(ACCOUNT, 'ada-lovelace', NOTE)).ok, true);
  assert.equal(unipile.requests.at(-1).url.slice(API.length), ACCOUNT + '/chats/chat-7/messages/send');
  world.chats = [{ chat_id: 'chat-a' }, { chat_id: 'chat-b' }];
  fresh();
  const unclear = await client.message(ACCOUNT, 'ada-lovelace', NOTE);
  assert.deepEqual([unclear.outcome, /more than one conversation/.test(unclear.detail), unipile.writes().length], ['refused', true, 0]);
  // A new conversation that carries no message id sent no message.
  world.chats = [];
  world.write = () => ({ object: 'ChatStarted', chat_id: 'chat-new', message_id: null });
  fresh();
  assert.deepEqual([(await client.message(ACCOUNT, 'ada-lovelace', NOTE)).outcome, unipile.writes().length], ['unknown', 1]);
  // Someone the account has only invited is not written to.
  world.member = profile({ network_distance: 'SECOND_DEGREE', relation_request_status: 'PENDING' });
  fresh();
  assert.deepEqual([(await client.message(ACCOUNT, 'ada-lovelace', NOTE)).outcome, unipile.requests.length], ['refused', 1]);
});

test('what a rep and a person have written to each other is read as the rep’s account, the latest last, and writes nothing', async () => {
  const API = 'https://api.unipile.com/v2/';
  const ACCOUNT = 'acc_rep00001';
  const message = (id, text, timestamp, extra = {}) => ({ object: 'Message', id, text, sender_id: 'x', chat_id: 'chat-7', timestamp, is_sender: false, is_hidden: false, is_deleted: false, is_event: false, ...extra });
  const world = {
    chats: [{ chat_id: 'chat-7', has_history: true }],
    messages: [
      message('m3', 'Happy to talk next week.', '2026-12-04T09:00:00.000Z'),
      message('m1', 'Thanks for connecting, Ada.', '2026-12-02T09:00:00.000Z', { is_sender: true }),
      message('m2', '  Did you see the migration   post? ', '2026-12-03T09:00:00.000Z', { is_sender: true }),
      message('e1', 'Ada reacted', '2026-12-04T10:00:00.000Z', { is_event: true }),
      message('d1', 'deleted', '2026-12-04T11:00:00.000Z', { is_deleted: true }),
      message('h1', 'hidden', '2026-12-04T12:00:00.000Z', { is_hidden: true }),
      message('n1', undefined, '2026-12-04T13:00:00.000Z'),
      { object: 'Other', text: 'not a message', timestamp: '2026-12-05T09:00:00.000Z' },
    ],
  };
  const unipile = recorder((request) => {
    const path = request.url.slice(API.length);
    if (path === ACCOUNT + '/users/ada-lovelace') return { object: 'UserProfile', id: 'ACoAAA_ada-1', public_identifier: 'ada-lovelace', display_name: 'Ada Lovelace', specifics: { network_distance: 'FIRST_DEGREE' } };
    if (path === ACCOUNT + '/users/ACoAAA_ada-1/chat') return { object: 'ChatLookup', data: world.chats };
    if (path === ACCOUNT + '/chats/chat-7/messages?limit=20') return { data: world.messages };
    return [404, { title: 'Not found' }];
  });
  const client = unipileClient({ key: 'service-key-for-test' }, unipile.http);

  const read = await client.conversation(ACCOUNT, 'ada-lovelace');
  assert.deepEqual(read.member, { providerId: 'ACoAAA_ada-1', name: 'Ada Lovelace', relation: 'connected' });
  // The messages people wrote, in the order they were written. An event, a deleted or hidden message and
  // one with no text are not among them.
  assert.deepEqual([read.state, read.messages], ['found', [{ mine: true, at: '2026-12-02T09:00:00.000Z', text: 'Thanks for connecting, Ada.' }, { mine: true, at: '2026-12-03T09:00:00.000Z', text: 'Did you see the migration post?' }, { mine: false, at: '2026-12-04T09:00:00.000Z', text: 'Happy to talk next week.' }]]);
  assert.deepEqual((await client.conversation(ACCOUNT, 'ada-lovelace', 1)).messages.map((entry) => entry.text), ['Happy to talk next week.']);
  // Three reads and no write.
  assert.deepEqual(unipile.requests.slice(0, 3).map((request) => [request.method, request.url.slice(API.length)]), [['GET', ACCOUNT + '/users/ada-lovelace'], ['GET', ACCOUNT + '/users/ACoAAA_ada-1/chat'], ['GET', ACCOUNT + '/chats/chat-7/messages?limit=20']]);
  assert.equal(unipile.writes().length, 0);
  // No conversation, and more than one with none that plainly holds the history: nothing is read further.
  world.chats = [];
  assert.deepEqual([(await client.conversation(ACCOUNT, 'ada-lovelace')).state, (await client.conversation(ACCOUNT, 'ada-lovelace')).messages], ['none', []]);
  world.chats = [{ chat_id: 'chat-a' }, { chat_id: 'chat-b' }];
  assert.equal((await client.conversation(ACCOUNT, 'ada-lovelace')).state, 'unclear');
  assert.equal(unipile.writes().length, 0);
});

test('a comment goes under the post its address names, or under the one comment it names, and nowhere else', async () => {
  const API = 'https://api.unipile.com/v2/';
  const ACCOUNT = 'acc_rep00001';
  const ACTIVITY = '7527812301882806272';
  const COMMENT = '7529293995156561920';
  const POST = 'https://www.linkedin.com/posts/ada-lovelace_retiring-java-8-activity-' + ACTIVITY + '-Yy7O';
  const REPLY = POST + '?commentUrn=' + encodeURIComponent(`urn:li:comment:(activity:${ACTIVITY},${COMMENT})`);

  // Which post an address is of. Tracking in the address changes nothing, and an address that does not
  // say which post, or names a comment of another post or a reply within a reply, is of none.
  assert.deepEqual(linkedinPost(POST), { activity: ACTIVITY });
  assert.deepEqual(linkedinPost(POST + '?utm_source=share&rcm=abc'), { activity: ACTIVITY });
  assert.deepEqual(linkedinPost(`https://www.linkedin.com/feed/update/urn:li:activity:${ACTIVITY}/`), { activity: ACTIVITY });
  assert.deepEqual(linkedinPost(REPLY), { activity: ACTIVITY, comment: COMMENT });
  assert.deepEqual(linkedinPost(postUrl({ activity: ACTIVITY, comment: COMMENT })), { activity: ACTIVITY, comment: COMMENT });
  assert.equal(postUrl({ activity: ACTIVITY }), `https://www.linkedin.com/feed/update/urn:li:activity:${ACTIVITY}/`);
  for (const bad of [REPLY.replace('activity-' + ACTIVITY, 'activity-' + COMMENT), POST + '?dashCommentUrn=x', REPLY + '&replyUrn=x', POST + '?commentUrn=nonsense', POST.replace('www.linkedin.com', 'example.org'), 'https://www.linkedin.com/in/ada-lovelace', 'https://www.linkedin.com/feed/', '', undefined]) assert.equal(linkedinPost(bad), null, String(bad));

  const world = {
    post: { object: 'Post', id: 'post/1', share_url: 'https://www.linkedin.com/posts/ada-lovelace_share', text: 'We are retiring   every Java 8 service by June 30.', permissions: { can_post_comments: true }, author: { object: 'User', id: 'ACoAAA_ada-1', public_identifier: 'ada-lovelace', display_name: 'Ada Lovelace' } },
    comments: [{ object: 'Comment', id: 'other-comment', text: 'Nice' }, { object: 'Comment', id: COMMENT, text: 'How many are left?' }],
    write: () => [201, { object: 'Comment', id: 'new-comment', author: { id: 'ACoAAA_rep' } }],
  };
  const unipile = recorder((request) => {
    const path = request.url.slice(API.length);
    if (request.method === 'POST') return world.write(path);
    if (path === ACCOUNT + '/posts/' + encodeURIComponent('activity:' + ACTIVITY)) return world.post;
    if (path.startsWith(ACCOUNT + '/posts/post%2F1/comments?')) return { data: new URL(request.url).searchParams.get('offset') === '0' ? world.comments : [] };
    return [404, { title: 'Not found' }];
  });
  const client = unipileClient({ key: 'service-key-for-test' }, unipile.http);
  const fresh = () => (unipile.requests.length = 0);
  const TEXT = 'Good to see a date on it. How are the last libraries staffed?';

  // The post is read by LinkedIn's own number for it, and what is shown of it is UniPile's answer.
  assert.deepEqual(await client.post(ACCOUNT, { activity: ACTIVITY }), { id: 'post/1', url: 'https://www.linkedin.com/posts/ada-lovelace_share', excerpt: 'We are retiring every Java 8 service by June 30.', author: { name: 'Ada Lovelace', slug: 'ada-lovelace' }, canComment: true });

  // A comment: the post is read again, then one request carries the words to the id that read returned.
  fresh();
  assert.deepEqual(await client.comment(ACCOUNT, { activity: ACTIVITY }, TEXT, 'Ada-Lovelace'), { ok: true, id: 'new-comment' });
  assert.deepEqual(unipile.requests.map((request) => [request.method, request.url.slice(API.length), request.body]), [['GET', ACCOUNT + '/posts/' + encodeURIComponent('activity:' + ACTIVITY), undefined], ['POST', ACCOUNT + '/posts/post%2F1/comments', { text: TEXT }]]);
  // A minimal post and confirmation also suffice. The provider id stays one encoded path segment.
  const fullPost = world.post;
  const confirmed = world.write;
  world.post = { object: 'Post', id: 'post/1', text: 'We are retiring every Java 8 service.', author: { display_name: 'Ada Lovelace', public_identifier: 'ada-lovelace' } };
  world.write = () => [201, { object: 'Comment', id: 'comment-9' }];
  fresh();
  assert.deepEqual(await client.comment(ACCOUNT, { activity: ACTIVITY }, TEXT, 'Ada-Lovelace'), { ok: true, id: 'comment-9' });
  assert.deepEqual(unipile.requests.map((request) => [request.method, request.url.slice(API.length), request.body]), [['GET', ACCOUNT + '/posts/' + encodeURIComponent('activity:' + ACTIVITY), undefined], ['POST', ACCOUNT + '/posts/post%2F1/comments', { text: TEXT }]]);
  world.post = fullPost;
  world.write = confirmed;
  // A reply: the comment the address names is found among the post's comments, and the words go under it.
  fresh();
  assert.deepEqual(await client.comment(ACCOUNT, { activity: ACTIVITY, comment: COMMENT }, TEXT, 'ada-lovelace'), { ok: true, id: 'new-comment' });
  assert.deepEqual(unipile.requests.map((request) => [request.method, request.url.slice(API.length)]), [['GET', ACCOUNT + '/posts/' + encodeURIComponent('activity:' + ACTIVITY)], ['GET', ACCOUNT + '/posts/post%2F1/comments?offset=0&limit=50'], ['POST', ACCOUNT + '/posts/post%2F1/comments/' + COMMENT]]);
  assert.deepEqual(unipile.requests.at(-1).body, { text: TEXT });
  // UniPile may list a comment under an encoded form of LinkedIn's id for it. It is still that comment.
  const encoded = Buffer.from(`urn:li:comment:(activity:${ACTIVITY},${COMMENT})`).toString('base64url');
  world.comments = [{ object: 'Comment', id: encoded }];
  fresh();
  assert.equal((await client.comment(ACCOUNT, { activity: ACTIVITY, comment: COMMENT }, TEXT)).ok, true);
  assert.equal(unipile.requests.at(-1).url.slice(API.length), ACCOUNT + '/posts/post%2F1/comments/' + encoded);

  // Nothing is written when the comment to reply under is not there or takes no replies, when the post is
  // someone else's, closed to comments or not found: a reply never falls back to the top of the post.
  const refusedWith = async (target, author, said) => {
    fresh();
    const refused = await client.comment(ACCOUNT, target, TEXT, author);
    assert.deepEqual([refused.ok, refused.outcome, said.test(refused.detail), unipile.writes().length], [false, 'refused', true, 0], String(said));
  };
  world.comments = [{ object: 'Comment', id: 'other-comment' }];
  await refusedWith({ activity: ACTIVITY, comment: COMMENT }, 'ada-lovelace', /could not be found on that post/);
  world.comments = [{ object: 'Comment', id: COMMENT, can_reply: false }];
  await refusedWith({ activity: ACTIVITY, comment: COMMENT }, 'ada-lovelace', /takes no replies/);
  await refusedWith({ activity: ACTIVITY }, 'grace-hopper', /not by the person this was written for/);
  const open = world.post;
  world.post = { ...open, can_comment: false };
  await refusedWith({ activity: ACTIVITY }, 'ada-lovelace', /does not let this account comment/);
  world.post = { ...open, permissions: { can_post_comments: false } };
  await refusedWith({ activity: ACTIVITY }, 'ada-lovelace', /does not let this account comment/);
  world.post = { ...open, object: 'Error' };
  await refusedWith({ activity: ACTIVITY }, 'ada-lovelace', /did not find that LinkedIn post/);
  world.post = open;
  await refusedWith({ activity: '7000000000000000000' }, 'ada-lovelace', /UniPile 404/);
  // What UniPile answers to the write, and what is known from it. One write each.
  for (const [answer, outcome] of [[() => [403, { detail: 'Comments are limited on this post.' }], 'refused'], [() => [500, {}], 'unknown'], [() => [201, { ok: true }], 'unknown'], [() => [201, { object: 'Comment', id: 'x', is_sender: false }], 'unknown'], [() => Promise.reject(new Error('socket hang up')), 'unknown']]) {
    fresh();
    world.write = answer;
    assert.deepEqual([(await client.comment(ACCOUNT, { activity: ACTIVITY }, TEXT, 'ada-lovelace')).outcome, unipile.writes().length], [outcome, 1]);
  }
});

test('a rep’s mailbox and LinkedIn account are reached as that rep, and verified before they are used', async () => {
  const REP = { teamId: 'T0EXAMPLE', userId: 'U0REP00001' };
  assert.deepEqual(subjectOf(REP), { type: 'user', id: 'slack:T0EXAMPLE:U0REP00001', issuer: 'slack:T0EXAMPLE' });

  // Settings: sending is off until it is switched on, and a pin is an id for an id.
  const none = outreachSettings({});
  assert.deepEqual([none.gmailConnector, none.senderDomains, none.sendEmail, none.sendLinkedin, [...none.linkedin], none.sandbox], [undefined, [], false, false, [], {}]);
  const set = outreachSettings({ GMAIL_CONNECTOR: ' accounts.google.com/account-research-gmail ', OUTREACH_SENDER_DOMAINS: '@Cognition.example, cognition.ai', GMAIL_SEND_ENABLED: 'true', LINKEDIN_SEND_ENABLED: 'yes', LINKEDIN_ACCOUNTS: 'u0rep00001=acc_rep00001, U0OTHER001=acc_other001 U0BAD=acc_x, notapin', OUTREACH_SANDBOX_EMAIL: ' Tester@Cognition.Example ', OUTREACH_SANDBOX_LINKEDIN: 'https://www.linkedin.com/in/test-profile' });
  assert.deepEqual([set.gmailConnector, set.senderDomains, set.sendEmail, set.sendLinkedin, set.sandbox], ['accounts.google.com/account-research-gmail', ['cognition.example', 'cognition.ai'], true, false, { email: 'tester@cognition.example', linkedin: 'test-profile' }]);
  assert.deepEqual([...set.linkedin], [['U0REP00001', { accountId: 'acc_rep00001' }], ['U0OTHER001', { accountId: 'acc_other001' }]]);
  // A pin can say whose LinkedIn it should be. A name can hold a space, so such pins are a line each.
  assert.deepEqual([...outreachSettings({ LINKEDIN_ACCOUNTS: 'U0REP00001=acc_rep00001=Rep Example\nU0OTHER001 = acc_other001 = other-person ; U0THIRD001=acc_third0001' }).linkedin], [['U0REP00001', { accountId: 'acc_rep00001', expected: 'Rep Example' }], ['U0OTHER001', { accountId: 'acc_other001', expected: 'other-person' }], ['U0THIRD001', { accountId: 'acc_third0001' }]]);
  assert.deepEqual(outreachSettings({ OUTREACH_SANDBOX_EMAIL: 'Tester <t@x.example>', OUTREACH_SANDBOX_LINKEDIN: 'https://example.com/in/x' }).sandbox, {});

  // Gmail: the token is asked for as that Slack user, with the two scopes, and the mailbox is whatever
  // Gmail says the token opens.
  const asked = [];
  const connect = {
    getToken: async (...args) => (asked.push(['getToken', ...args]), 'token-for-test'),
    startAuthorization: async (...args) => (asked.push(['startAuthorization', ...args]), { url: 'https://vercel.example/connect/authorize?request=abc', verifier: 'v', request: 'r' }),
  };
  const gmail = recorder(() => ({ emailAddress: 'Rep@Cognition.Example' }));
  const env = { GMAIL_CONNECTOR: 'accounts.google.com/account-research-gmail' };
  const mailbox = await mailboxOf(REP, {}, { env, connect, http: gmail.http });
  assert.deepEqual([mailbox.ok, mailbox.address, typeof mailbox.client.send], [true, 'rep@cognition.example', 'function']);
  assert.deepEqual(asked, [['getToken', 'accounts.google.com/account-research-gmail', { subject: subjectOf(REP), scopes: ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.compose'] }, { forceRefresh: false }]]);
  assert.deepEqual([gmail.requests.length, gmail.requests[0].url, gmail.requests[0].headers.authorization], [1, 'https://gmail.googleapis.com/gmail/v1/users/me/profile', 'Bearer token-for-test']);
  // Before a write the grant is asked for again, not taken from memory.
  await mailboxOf(REP, { fresh: true }, { env, connect, http: gmail.http });
  assert.deepEqual(asked.at(-1)[3], { forceRefresh: true });
  // Not set up, not signed in, a grant Google no longer accepts, a mailbox outside the domains this
  // server sends from, and Connect out of reach.
  assert.deepEqual(await mailboxOf(REP, {}, { env: {}, connect, http: gmail.http }), { ok: false, reason: 'not_configured' });
  for (const error of [Object.assign(new Error('No valid token'), { name: 'NoValidTokenError' }), Object.assign(new Error('Authorize'), { code: 'user_authorization_required' })]) assert.deepEqual(await mailboxOf(REP, {}, { env, connect: { ...connect, getToken: async () => Promise.reject(error) }, http: gmail.http }), { ok: false, reason: 'not_connected' });
  assert.deepEqual(await mailboxOf(REP, {}, { env, connect, http: recorder(() => [401, {}]).http }), { ok: false, reason: 'not_connected' });
  assert.deepEqual(await mailboxOf(REP, {}, { env: { ...env, OUTREACH_SENDER_DOMAINS: 'cognition.ai' }, connect, http: gmail.http }), { ok: false, reason: 'not_allowed', address: 'rep@cognition.example' });
  assert.equal((await mailboxOf(REP, {}, { env: { ...env, OUTREACH_SENDER_DOMAINS: 'cognition.example' }, connect, http: gmail.http })).ok, true);
  const unreachable = await mailboxOf(REP, {}, { env, connect: { ...connect, getToken: async () => Promise.reject(new Error('Failed to get token: 500')) }, http: gmail.http });
  assert.deepEqual([unreachable.ok, unreachable.reason], [false, 'error']);
  const broken = await mailboxOf(REP, {}, { env, connect, http: recorder(() => [500, { error: { message: 'Backend error for token-for-test' } }]).http });
  assert.deepEqual([broken.reason, broken.detail.includes('token-for-test')], ['error', false]);

  // The sign-in link is made for that Slack user, and Google asks which account.
  asked.length = 0;
  assert.deepEqual(await gmailSignIn(REP, { env, connect }), { ok: true, url: 'https://vercel.example/connect/authorize?request=abc' });
  assert.deepEqual(asked, [['startAuthorization', 'accounts.google.com/account-research-gmail', { subject: subjectOf(REP), scopes: ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.compose'] }, { deviceCode: true, prompt: 'select_account' }]]);
  assert.deepEqual(await gmailSignIn(REP, { env: {}, connect }), { ok: false, reason: 'not_configured' });
  assert.equal((await gmailSignIn(REP, { env, connect: { ...connect, startAuthorization: async () => ({ url: 'javascript:alert(1)' }) } })).ok, false);
  assert.equal((await gmailSignIn(REP, { env, connect: { ...connect, startAuthorization: async () => Promise.reject(new Error('Failed to start authorization')) } })).reason, 'error');

  // LinkedIn: the account pinned to that Slack user and no other, read from UniPile each time, under the
  // name LinkedIn shows for its owner.
  const account = { object: 'Account', id: 'acc_rep00001', provider: 'linkedin', status: 'running', is_locked: false, name: 'Rep Example', user_id: 'ACoAAA_rep' };
  const unipile = recorder((request) => (request.url.endsWith('/users/me') ? { object: 'UserProfile', id: 'ACoAAA_rep', public_identifier: 'rep-example', display_name: 'Rep Example' } : request.url.endsWith('accounts/acc_rep00001') ? account : [404, { title: 'Not found' }]));
  const linked = { UNIPILE_API_KEY: 'service-key-for-test', LINKEDIN_ACCOUNTS: 'U0REP00001=acc_rep00001' };
  const seat = await linkedinSeat(REP, { env: linked, http: unipile.http });
  assert.deepEqual([seat.ok, seat.accountId, seat.name, typeof seat.client.invite], [true, 'acc_rep00001', 'Rep Example', 'function']);
  assert.deepEqual(unipile.requests.map((request) => [request.method, request.url]), [['GET', 'https://api.unipile.com/v2/accounts/acc_rep00001'], ['GET', 'https://api.unipile.com/v2/acc_rep00001/users/me']]);
  // Nobody else has that account, and nobody has one without a pin or a key.
  assert.deepEqual(await linkedinSeat({ ...REP, userId: 'U0OTHER001' }, { env: linked, http: unipile.http }), { ok: false, reason: 'not_connected' });
  assert.deepEqual(await linkedinSeat(REP, { env: { LINKEDIN_ACCOUNTS: linked.LINKEDIN_ACCOUNTS }, http: unipile.http }), { ok: false, reason: 'not_configured' });
  // A pin that says whose account it is holds only for that member, by public name or by name.
  for (const expected of ['rep-example', 'REP EXAMPLE']) assert.equal((await linkedinSeat(REP, { env: { ...linked, LINKEDIN_ACCOUNTS: 'U0REP00001=acc_rep00001=' + expected }, http: unipile.http })).ok, true, expected);
  const mismatch = await linkedinSeat(REP, { env: { ...linked, LINKEDIN_ACCOUNTS: 'U0REP00001=acc_rep00001=Someone Else' }, http: unipile.http });
  assert.deepEqual([mismatch.ok, mismatch.reason, /belongs to another member than the pin says/.test(mismatch.detail)], [false, 'error', true]);
  // A pinned account UniPile does not hold, or that is not working, is nobody's seat. The key is never said.
  const missing = await linkedinSeat(REP, { env: { ...linked, LINKEDIN_ACCOUNTS: 'U0REP00001=acc_gone00001' }, http: recorder(() => [404, { detail: 'No account for service-key-for-test' }]).http });
  assert.deepEqual([missing.reason, missing.detail.includes('service-key-for-test')], ['error', false]);
});
