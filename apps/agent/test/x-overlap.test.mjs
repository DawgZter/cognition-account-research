// Calls that overlap, and a caller that is held up, in the paid lookups behind X: the professional profile
// lookup (lib/x-discovery.ts), the buying group's provider profiles and a search of posts
// (lib/x-signals.ts). Nothing here reaches Deepline's providers, the profile lookup, xAI or X. Each caller
// has stand-ins of its own, so what one caller asked and paid for is counted apart from every other's, and
// a stand-in can be told to wait at a named point until the test lets it go. No test waits on a clock to
// put two callers in an order: the order is the one the test releases them in.
//
// The store is the hosted one, as an in-memory map with versions: a write that names a stale version is
// refused, and one read can be held back after it has taken its copy, which is how a caller comes to act
// on a record that has moved on since. Every person, address and handle is invented.
//
// What these hold: who is asked about is decided where the round's place is taken and never on an older
// copy; a round that is slow keeps its place; a round that lost its place asks nobody else, saves nothing
// and frees nothing; and nothing private reaches the store on the way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
for (const name of ['VERCEL', 'RESEARCH_MODEL', 'DEEPLINE_STUB_FAIL', 'THE_ORG_API_KEY', 'XAI_API_KEY', 'X_SEARCH_MODEL', 'CRUSTDATA_SIGNALS', 'RESEARCH_MAX_X_SEARCHES', 'PROFILE_LOOKUP_MCP_URL', 'PROFILE_LOOKUP_MCP_TOKEN', 'RESEARCH_MAX_PROFILE_LOOKUPS', 'ACCOUNT_STORE_PREFIX', 'BLOB_READ_WRITE_TOKEN'])
  delete process.env[name];
// The files are named too, so a write to them by mistake would land somewhere harmless.
Object.assign(process.env, { ACCOUNT_STORE: 'blob', ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'x-overlap-test-')), 'accounts'), DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'), ORG_CHART_SOURCE: 'off' });

const { emptyAccount, newRun, readAccount, setBlobClient, updateAccount } = await import('../lib/store.ts');
const { attachGroupProfiles, keepHandles, PROFILE_SEARCH, searchAccountPosts, xLimits, xState } = await import('../lib/x-signals.ts');
const { discoverGroupProfiles, discoveryLimits, PROFILE_MCP } = await import('../lib/x-discovery.ts');

// ---------------------------------------------------------------- Waiting points
// A point a stand-in waits at. `reached` settles when the stand-in gets there, and `release` lets it go
// on. Every one is let go when its test ends, however it ends, so a caller left waiting cannot hold the
// process open.
const waiting = [];
const point = () => {
  let arrive;
  let release;
  const reached = new Promise((resolve) => (arrive = resolve));
  const wait = new Promise((resolve) => (release = resolve));
  waiting.push(release);
  return { reached, wait, arrive, release };
};
const letGo = () => waiting.splice(0).forEach((release) => release());
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Looks until something is so, for two seconds at most. Used only where the thing waited for is a
// timer's doing.
const until = async (check, what) => {
  for (let tries = 0; tries < 400; tries++) {
    if (await check()) return;
    await pause(5);
  }
  assert.fail('Never happened: ' + what);
};

// ---------------------------------------------------------------- The store
const blobs = new Map();
let version = 0;
// A read to hold back: it takes its copy of the document, then waits. What it hands on is that copy,
// however the document has changed by then.
let stalled = null;
setBlobClient({
  async read(path) {
    const found = blobs.get(path);
    const copy = found ? { text: found.text, version: found.version } : null;
    if (stalled && stalled.path === path) {
      const held = stalled;
      stalled = null;
      held.arrive();
      await held.wait;
    }
    return copy;
  },
  async write(path, text, expected) {
    if ((blobs.get(path)?.version ?? null) !== expected) return false;
    blobs.set(path, { text, version: 'v' + ++version });
    return true;
  },
  async put() {},
  async list(prefix) {
    return [...blobs.keys()].filter((path) => path.startsWith(prefix));
  },
});
const stallNextRead = (domain) => (stalled = { path: `accounts/${domain}.json`, ...point() });
const saved = (domain) => blobs.get(`accounts/${domain}.json`).text;

// ---------------------------------------------------------------- An account
const linkedin = (slug) => 'https://www.linkedin.com/in/' + slug;
const keyOf = (name) => name.toLowerCase().replace(/\s+/g, '-');
// An account in an open run, with these people published to its buying group and no handle for anybody.
const seed = (domain, names) =>
  updateAccount(
    domain,
    (account) => {
      const at = new Date().toISOString();
      account.run.status = 'running';
      account.identity = { ...account.identity, status: 'resolved', name: 'Example Systems' };
      for (const name of names) {
        const [firstName, lastName] = name.split(' ');
        account.people[keyOf(name)] = { key: keyOf(name), name, firstName, lastName, title: 'Staff Software Engineer', linkedinUrl: linkedin(keyOf(name)), source: 'A role search', foundBy: [], evidence: { role: [], company: [], identity: [] }, observedAt: at, publishedAt: at, email: { status: 'pending' }, phone: { status: 'pending' } };
      }
    },
    () => emptyAccount(domain, newRun('first', 'agent', 'test model')),
  );
// A moment longer ago than a place lasts, as a place's `at`: what the record shows when whoever holds
// the place has not renewed it for that long.
const longAgo = (lastsMs) => new Date(Date.now() - lastsMs - 60_000).toISOString();

// ---------------------------------------------------------------- The profile lookup's callers
// A made-up token, built so it is not a literal anywhere.
const TOKEN = ['lookup', 'value', 'for', 'this', 'test'].join('-');
const ENV = { PROFILE_LOOKUP_MCP_URL: PROFILE_MCP.url, PROFILE_LOOKUP_MCP_TOKEN: TOKEN };
// What must never be written to the store: an address a provider returned, a profile the lookup
// suggested that was not confirmed by the round that saved, and the token.
const PRIVATE = ['mailbox.example', 'ada_x', TOKEN];
const lookupResult = (status, reason, more = {}) => ({ status, reason, candidates: [], flags: [], retryable: false, ...more });
const envelope = (summary, result) => ({ content: [{ type: 'text', text: summary }, { type: 'text', text: JSON.stringify(result) }] });
const suggests = (handle) => envelope(`Found one professional X candidate: @${handle}.`, lookupResult('found', 'x_profile_in_record', { candidates: [{ handle, url: 'https://x.com/' + handle }] }));
const nobody = () => envelope('No match: the professional index record for this person states no X account.', lookupResult('no_match', 'no_x_profile_in_record'));
// A public page that ties a handle to a person, as the check that confirms a profile returns it.
const anchor = (name, handle) => ({ verified: true, anchor: { kind: 'conference page', url: 'https://conf.example.org/speakers/' + keyOf(name), shown: `${name} (@${handle}), Staff Software Engineer at Example Systems` } });
// One caller's stand-ins. Every provider answers with a personal address at the first asking, so a
// person costs one purchase a round. `lookup` names the profile the lookup suggests for a person, and
// `check` is the check that confirms a profile: left out, it confirms nothing. `hold(key)` makes the
// provider wait when it is next asked about that person.
function caller({ lookup = {}, check } = {}) {
  const [bought, requests, checked, holds] = [[], [], [], new Map()];
  const emails = async (action, input) => {
    const person = String(input.profile ?? input.linkedin_url).split('/').at(-1);
    bought.push(`${person} ${action}`);
    const held = holds.get(person);
    if (held) {
      holds.delete(person);
      held.arrive();
      await held.wait;
    }
    return { profile: { url: linkedin(person), personal_email: [`${person}@mailbox.example`] } };
  };
  const http = async (address, init) => {
    assert.equal(address, PROFILE_MCP.url, 'the lookup is asked at its one address');
    const body = JSON.parse(init.body);
    requests.push(body.method);
    if (body.method === 'initialize') return Response.json({ jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} } } }, { headers: { 'mcp-session-id': 'session-1' } });
    if (body.method === 'notifications/initialized') return new Response(null, { status: 202 });
    const handle = lookup[body.params.arguments.expected_name];
    return Response.json({ jsonrpc: '2.0', id: body.id, result: handle ? suggests(handle) : nobody() });
  };
  const corroborate = async (candidate) => {
    checked.push(candidate.handle);
    return check ? check(candidate) : { verified: false, reason: 'No public page ties this profile to them.' };
  };
  const read = async () => {
    throw new Error('no page is read here');
  };
  return { bought, requests, checked, deps: { read, http, emails, corroborate, env: ENV, sleep: async () => {} }, hold: (key) => holds.set(key, point()).get(key) };
}
const discover = (domain, who, input = {}) => discoverGroupProfiles(domain, input, who.deps);
const whoWasBought = (who) => who.bought.map((entry) => entry.split(' ')[0]);
const stands = (result) => result.people.map((person) => [person.key, person.outcome, person.next, person.handle]);

test('who is asked about is decided where the round’s place is taken, so a caller with an older copy of the record pays for nobody twice', async (t) => {
  t.after(letGo);
  const domain = 'snapshot.example.com';
  await seed(domain, ['Ada Lovelace', 'Grace Hopper']);

  // One caller reads the record while nobody has been looked up, and is held up there with that copy.
  const [early, late] = [caller(), caller()];
  const held = stallNextRead(domain);
  const second = discover(domain, late);
  await held.reached;

  // Meanwhile another caller makes the whole round: both people, one purchase each, and its place given up.
  const first = await discover(domain, early);
  assert.deepEqual([first.status, first.asked, first.allowance, whoWasBought(early)], ['done', ['ada-lovelace', 'grace-hopper'], { allowed: 12, used: 2 }, ['ada-lovelace', 'grace-hopper']]);
  assert.deepEqual(stands(first), [['ada-lovelace', 'no_match', 'none', undefined], ['grace-hopper', 'no_match', 'none', undefined]]);
  assert.equal(xState(await readAccount(domain)).discovering, undefined);

  // The first caller goes on with its copy, on which both are still to be looked up and nobody holds
  // the place. It asks nobody: on the record as it is when the place would be taken, both are settled.
  held.release();
  const stale = await second;
  assert.deepEqual([stale.status, stale.allowance, late.bought, late.requests, late.checked], ['nothing_to_do', { allowed: 12, used: 2 }, [], [], []]);
  assert.deepEqual(stands(stale), stands(first));
  const record = await readAccount(domain);
  assert.deepEqual([record.run.lookups.xProfileLookups, xState(record).discovering, xState(record).discovery.map((entry) => [entry.key, entry.attempts])], [2, undefined, [['ada-lovelace', 1], ['grace-hopper', 1]]]);
});

test('a round that lost its place asks nobody else, saves nothing and frees nothing, and the round that took the place over is the record', async (t) => {
  t.after(letGo);
  const domain = 'takeover.example.com';
  await seed(domain, ['Ada Lovelace', 'Grace Hopper', 'Barbara Liskov', 'Edsger Dijkstra']);

  // The first round is held up on a provider in its first batch of three. What it will come back with
  // is a profile for Ada that its check confirms.
  const first = caller({ lookup: { 'Ada Lovelace': 'ada_x' }, check: () => anchor('Ada Lovelace', 'ada_x') });
  const stuck = first.hold('ada-lovelace');
  const firstRound = discover(domain, first);
  await stuck.reached;
  assert.deepEqual(whoWasBought(first), ['ada-lovelace', 'grace-hopper', 'barbara-liskov']);
  const firstPlace = xState(await readAccount(domain)).discovering;
  assert.equal(typeof firstPlace.by, 'string');

  // It is held up for longer than a place lasts without being renewed, as a server that was frozen is.
  // A second round finds the place left behind and takes it over. It asks about all four again, which
  // is the one case where anybody is paid for twice. For it, nothing confirms Ada's profile.
  await pause(5);
  await updateAccount(domain, (account) => {
    account.x.discovering.at = longAgo(discoveryLimits.claimMs);
  });
  const second = caller({ lookup: { 'Ada Lovelace': 'ada_x' } });
  const busy = second.hold('ada-lovelace');
  const secondRound = discover(domain, second);
  await busy.reached;
  const secondPlace = xState(await readAccount(domain)).discovering;
  assert.notEqual(secondPlace.by, firstPlace.by);
  assert.deepEqual(whoWasBought(second), ['ada-lovelace', 'grace-hopper', 'barbara-liskov']);

  // The first round comes back while the second is still at work. Its check confirmed the profile, and
  // none of it is saved: no handle, no outcome. It does not go on to its second batch, so Edsger is not
  // paid for by a round that no longer holds the place. And the place is still the second round's.
  stuck.release();
  const lost = await firstRound;
  assert.deepEqual([lost.status, first.checked, whoWasBought(first)], ['in_progress', ['ada_x'], ['ada-lovelace', 'grace-hopper', 'barbara-liskov']]);
  assert.match(lost.note, /Nothing this round found was kept/);
  assert.deepEqual(stands(lost), [['ada-lovelace', 'not_looked_up', 'lookup', undefined], ['grace-hopper', 'not_looked_up', 'lookup', undefined], ['barbara-liskov', 'not_looked_up', 'lookup', undefined], ['edsger-dijkstra', 'not_looked_up', 'lookup', undefined]]);
  let record = await readAccount(domain);
  assert.deepEqual([xState(record).handles, xState(record).discovery ?? [], xState(record).discovering], [[], [], secondPlace]);
  assert.deepEqual(record.run.steps.filter((step) => step.source === 'Profile lookup').map((step) => step.status), ['skipped', 'running']);
  assert.ok(!JSON.stringify(lost).includes('ada_x'));

  // So a third caller still finds a round under way, and asks and pays for nothing.
  const third = caller();
  const waited = await discover(domain, third);
  assert.deepEqual([waited.status, third.bought, third.requests], ['in_progress', [], []]);

  // The second round finishes all four and saves. Ada's profile was confirmed by nothing in the round
  // that saved, so it is not hers, and the handle is nowhere on the record.
  busy.release();
  const won = await secondRound;
  assert.deepEqual([won.status, won.asked, won.allowance, whoWasBought(second)], ['done', ['ada-lovelace', 'grace-hopper', 'barbara-liskov', 'edsger-dijkstra'], { allowed: 12, used: 8 }, ['ada-lovelace', 'grace-hopper', 'barbara-liskov', 'edsger-dijkstra']]);
  assert.deepEqual(stands(won), [['ada-lovelace', 'candidate_unconfirmed', 'none', undefined], ['grace-hopper', 'no_match', 'none', undefined], ['barbara-liskov', 'no_match', 'none', undefined], ['edsger-dijkstra', 'no_match', 'none', undefined]]);
  record = await readAccount(domain);
  assert.deepEqual([xState(record).handles, xState(record).discovering, xState(record).discovery.map((entry) => [entry.key, entry.outcome, entry.settled, entry.attempts])], [
    [],
    undefined,
    [['ada-lovelace', 'candidate_unconfirmed', true, 1], ['grace-hopper', 'no_match', true, 1], ['barbara-liskov', 'no_match', true, 1], ['edsger-dijkstra', 'no_match', true, 1]],
  ]);
  assert.deepEqual(record.run.steps.filter((step) => step.source === 'Profile lookup').map((step) => step.status), ['skipped', 'done']);
  assert.equal(first.bought.length, 3);
});

test('a round that comes back after the round that replaced it has finished writes nothing over it', async (t) => {
  t.after(letGo);
  const domain = 'late.example.com';
  await seed(domain, ['Ada Lovelace']);

  const first = caller({ lookup: { 'Ada Lovelace': 'ada_x' }, check: () => anchor('Ada Lovelace', 'ada_x') });
  const stuck = first.hold('ada-lovelace');
  const firstRound = discover(domain, first);
  await stuck.reached;
  await pause(5);
  await updateAccount(domain, (account) => {
    account.x.discovering.at = longAgo(discoveryLimits.claimMs);
  });

  // The round that takes the place over runs to its end: the profile is confirmed by nothing, and that
  // is saved as settled.
  const second = caller({ lookup: { 'Ada Lovelace': 'ada_x' } });
  const won = await discover(domain, second);
  assert.deepEqual([won.status, stands(won)], ['done', [['ada-lovelace', 'candidate_unconfirmed', 'none', undefined]]]);
  const settled = structuredClone(xState(await readAccount(domain)));
  assert.deepEqual([settled.handles, settled.discovering], [[], undefined]);

  // The first round lands last, with a profile its own check confirmed. The later answer stays as it
  // is: the handle is not saved, the outcome is not replaced, and nothing is asked again.
  stuck.release();
  const lost = await firstRound;
  assert.deepEqual([lost.status, first.checked, stands(lost)], ['in_progress', ['ada_x'], [['ada-lovelace', 'candidate_unconfirmed', 'none', undefined]]]);
  assert.deepEqual(xState(await readAccount(domain)), settled);
  assert.deepEqual([first.bought.length, second.bought.length], [1, 1]);
  assert.deepEqual([(await discover(domain, caller())).status, saved(domain).includes('ada_x')], ['nothing_to_do', false]);
});

test('a round that is slow and still at work keeps its place, and what its check confirms is saved', async (t) => {
  const beatMs = discoveryLimits.beatMs;
  t.after(() => {
    discoveryLimits.beatMs = beatMs;
    letGo();
  });
  // The round renews its place every few milliseconds here, where a server does it every half minute.
  discoveryLimits.beatMs = 5;
  const domain = 'slow.example.com';
  await seed(domain, ['Ada Lovelace']);

  const slow = caller({ lookup: { 'Ada Lovelace': 'ada_slow' }, check: () => anchor('Ada Lovelace', 'ada_slow') });
  const stuck = slow.hold('ada-lovelace');
  const round = discover(domain, slow);
  await stuck.reached;

  // The record is made to show a place nobody has renewed for longer than one lasts. The round is still
  // at work on a slow provider, and renews it by itself.
  await updateAccount(domain, (account) => {
    account.x.discovering.at = longAgo(discoveryLimits.claimMs);
  });
  const fresh = async () => Date.now() - Date.parse(xState(await readAccount(domain)).discovering.at) < discoveryLimits.claimMs;
  await until(fresh, 'the round at work renewed its place');

  // So another caller finds it under way, and pays for nothing.
  const other = caller();
  const waited = await discover(domain, other);
  assert.deepEqual([waited.status, other.bought, other.requests], ['in_progress', [], []]);

  // The provider answers at last. The round is the one that holds the place, so what it found is saved:
  // the handle, with the public page that ties it to her.
  stuck.release();
  const done = await round;
  assert.deepEqual([done.status, done.asked, stands(done), slow.bought.length], ['done', ['ada-lovelace'], [['ada-lovelace', 'verified', 'none', 'ada_slow']], 1]);
  const record = await readAccount(domain);
  assert.deepEqual([xState(record).handles.map((entry) => [entry.handle, entry.evidence.kind, entry.evidence.person]), xState(record).discovering, record.run.lookups.xProfileLookups], [[['ada_slow', 'anchor', 'ada-lovelace']], undefined, 1]);
});

// ---------------------------------------------------------------- A search of posts
// xAI and X's embed service, as stand-ins of one caller. xAI answers with `reply`, and `hold()` makes its
// next answer wait. X returns a post by its id, under whoever wrote it.
const KEY = ['xai', 'value', 'for', 'this', 'test'].join('-');
const NOW = new Date('2026-12-08T15:00:00Z');
const idAt = (iso) => ((BigInt(Date.parse(iso)) - 1288834974657n) << 22n).toString();
const [older, newer] = [idAt('2026-11-20T10:00:00Z'), idAt('2026-11-27T10:00:00Z')];
const posts = new Map([
  [older, { handle: 'ada_builds', name: 'Ada Lovelace', text: 'We moved 40 services off Java 8 and the last 12 services are the hard ones.' }],
  [newer, { handle: 'ada_builds', name: 'Ada Lovelace', text: 'The last 12 services are off Java 8 as of this morning.' }],
]);
const urlOf = (id) => `https://x.com/ada_builds/status/${id}`;
const citing = (id, postedOn) => () =>
  Response.json({
    status: 'completed',
    error: null,
    output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify({ leads: [{ handle: 'ada_builds', post_url: urlOf(id), posted_on: postedOn, is_reply: false, passage: posts.get(id).text, reading: 'What the search makes of it.' }] }), annotations: [] }] }],
    citations: [`https://x.com/i/status/${id}`],
    usage: { num_server_side_tools_used: 2, server_side_tool_usage_details: { x_search_calls: 2 } },
  });
function asker(reply) {
  const calls = [];
  let held = null;
  const http = async (address, init = {}) => {
    const url = new URL(address);
    if (url.host === 'api.x.ai') {
      calls.push(JSON.parse(init.body).tools[0].allowed_x_handles);
      if (held) {
        const mine = held;
        held = null;
        mine.arrive();
        await mine.wait;
      }
      return reply();
    }
    assert.equal(url.host, 'publish.twitter.com', 'no other host is asked directly');
    const id = new URL(url.searchParams.get('url')).pathname.split('/').at(-1);
    const post = posts.get(id);
    if (!post) return new Response('{}', { status: 404 });
    return Response.json({ author_name: post.name, author_url: 'https://twitter.com/' + post.handle, html: `<blockquote class="twitter-tweet"><p lang="en" dir="ltr">${post.text}</p>&mdash; ${post.name} (@${post.handle})</blockquote>` });
  };
  const read = async () => {
    throw new Error('no page is read here');
  };
  return { calls, deps: { read, http, env: { XAI_API_KEY: KEY }, now: NOW, sleep: async () => {} }, hold: () => (held = point()) };
}
const QUESTION = 'moving off Java 8, what is left';
const search = (domain, who) => searchAccountPosts(domain, { query: QUESTION, handles: ['ada_builds'] }, who.deps);
// An account with one published person and her verified handle: one an independent public page ties to
// her, saved as the check that confirms a profile saves one. A provider's profile alone verifies nothing.
const withHandle = async (domain) => {
  await seed(domain, ['Ada Lovelace']);
  await updateAccount(domain, (account) => void keepHandles(account, [{ handle: 'ada_builds', owner: 'person', person: 'Ada Lovelace', evidence: { kind: 'anchor', url: 'https://github.com/ada-lovelace', anchor: 'GitHub profile', shown: 'Ada Lovelace gives x.com/ada_builds as their X account.', person: 'ada-lovelace' } }]));
};
// The record is made to show a search nobody has finished within the time one can take.
const leftBehind = (domain) =>
  updateAccount(domain, (account) => {
    account.x.searches.find((one) => !one.outcome).at = longAgo(xLimits.claimMs);
  });
const urls = (result) => result.sources.map((post) => post.url);

test('a search that lost its place does not replace the answer saved by the search that took it over', async (t) => {
  t.after(letGo);
  const domain = 'saved.example.com';
  await withHandle(domain);

  // The first search is held up at xAI, and what it will come back with is the older post.
  const first = asker(citing(older, '2026-11-20'));
  const stuck = first.hold();
  const firstSearch = search(domain, first);
  await stuck.reached;
  const place = xState(await readAccount(domain)).searches[0];
  assert.deepEqual([typeof place.by, place.outcome], ['string', undefined]);

  // It is held up for longer than a search can take. The same question asked again takes the place
  // over, finds the later post and saves it.
  await pause(5);
  await leftBehind(domain);
  const second = asker(citing(newer, '2026-11-27'));
  const won = await search(domain, second);
  assert.deepEqual([won.status, urls(won), won.allowance.used], ['found', [urlOf(newer)], 2]);

  // The first search comes back last. Its own caller is handed the post X returned for it, and the
  // saved answer is still the later one.
  stuck.release();
  const lost = await firstSearch;
  assert.deepEqual([lost.status, urls(lost)], ['found', [urlOf(older)]]);
  const record = await readAccount(domain);
  assert.deepEqual(xState(record).searches.map((one) => [one.outcome?.status, one.outcome?.sources.map((post) => post.url), 'by' in one]), [['found', [urlOf(newer)], false]]);
  // Asked once more, the question is answered from what was saved, and xAI is not asked a third time.
  const third = asker(() => assert.fail('the saved answer is handed back'));
  const again = await search(domain, third);
  assert.deepEqual([typeof again.repeated, urls(again), third.calls, again.allowance.used, record.run.lookups.xSearches], ['string', [urlOf(newer)], [], 2, 2]);
});

test('a search that lost its place and then fails does not give up the place of the search that took it over', async (t) => {
  t.after(letGo);
  const domain = 'place.example.com';
  await withHandle(domain);

  // The first search is held up at xAI, and will fail when it comes back.
  const first = asker(() => Response.json({ error: 'Internal error' }, { status: 500 }));
  const stuck = first.hold();
  const firstSearch = search(domain, first);
  await stuck.reached;
  await pause(5);
  await leftBehind(domain);

  // The same question takes the place over, and is itself still waiting on xAI.
  const second = asker(citing(newer, '2026-11-27'));
  const busy = second.hold();
  const secondSearch = search(domain, second);
  await busy.reached;

  // The first search fails. A search that fails gives its place up so the question can be asked again,
  // but the place is no longer its own: the second search's place stays where it is.
  stuck.release();
  const lost = await firstSearch;
  assert.deepEqual([lost.status, first.calls.length], ['error', 2]);
  assert.equal(xState(await readAccount(domain)).searches.filter((one) => !one.outcome).length, 1);
  // So the question asked a third time finds it under way, and xAI is not asked beside the second search.
  const third = asker(() => assert.fail('a search of this question is under way'));
  const waited = await search(domain, third);
  assert.deepEqual([waited.status, waited.code, third.calls], ['not_searched', 'in_progress', []]);

  busy.release();
  const won = await secondSearch;
  assert.deepEqual([won.status, urls(won), won.allowance.used, second.calls.length], ['found', [urlOf(newer)], 2, 1]);
  const record = await readAccount(domain);
  assert.deepEqual([xState(record).searches.map((one) => one.outcome?.status), record.run.lookups.xSearches], [['found'], 2]);
});

// ---------------------------------------------------------------- The buying group's profiles
test('two lookups of the buying group’s profiles that start together ask the provider once', async (t) => {
  const pollMs = PROFILE_SEARCH.pollMs;
  t.after(() => {
    PROFILE_SEARCH.pollMs = pollMs;
    letGo();
  });
  // A call that finds a round under way looks again every few milliseconds here.
  PROFILE_SEARCH.pollMs = 5;
  const domain = 'group.example.com';
  await seed(domain, ['Ada Lovelace', 'Grace Hopper']);

  const profile = (name, slug) => ({ basic_profile: { name }, social_handles: { professional_network_identifier: { profile_url: linkedin(keyOf(name)) }, twitter_identifier: { slug } } });
  const asked = [];
  let held = point();
  const stuck = held;
  const profiles = async (input) => {
    asked.push(input.filters.conditions[1].value);
    if (held) {
      const mine = held;
      held = null;
      mine.arrive();
      await mine.wait;
    }
    return { profiles: [profile('Ada Lovelace', 'ada_builds'), profile('Grace Hopper', '')] };
  };

  // The first call is waiting on the provider when the second one starts, as two tools called side by
  // side do. The second asks nothing while the first holds the round's place.
  const first = attachGroupProfiles(domain, { profiles });
  await stuck.reached;
  const second = attachGroupProfiles(domain, { profiles });
  await pause(25);
  assert.deepEqual(asked, [['Ada Lovelace', 'Grace Hopper']]);

  // The provider answers. The first call saves what it said, and the second finds nobody left to ask
  // about, so it goes on with what the record now holds. What a profile states is saved as a candidate,
  // and the caller is told who holds one and not what it is.
  stuck.release();
  const [one, two] = await Promise.all([first, second]);
  assert.deepEqual([one.looked.map((entry) => [entry.key, entry.candidate]), two, asked.length, JSON.stringify(one).includes('ada_builds')], [[['ada-lovelace', true], ['grace-hopper', undefined]], { looked: [] }, 1, false]);
  const record = await readAccount(domain);
  assert.deepEqual([xState(record).handles.map((entry) => entry.handle), xState(record).profiles.map((lookup) => lookup.key), xState(record).profiling], [['ada_builds'], ['ada-lovelace', 'grace-hopper'], undefined]);
  // A call after that asks nothing either.
  assert.deepEqual([await attachGroupProfiles(domain, { profiles }), asked.length], [{ looked: [] }, 1]);
});

test('through all of it nothing private reached the store', () => {
  assert.ok(blobs.size > 0);
  for (const [path, blob] of blobs) for (const secret of PRIVATE) assert.ok(!blob.text.includes(secret), `${secret} in ${path}`);
});
