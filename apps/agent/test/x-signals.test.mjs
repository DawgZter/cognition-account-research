// Handles from a team page whose links this server's own reader drops. Nothing here reaches the web,
// Deepline, Context.dev or X: pages are a map of text, the second copy of a page is a stand-in for the
// provider's answer, and the Deepline CLI is the stub script. The company and its people are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'RESEARCH_MODEL', 'DEEPLINE_STUB_FAIL', 'THE_ORG_API_KEY', 'XAI_API_KEY', 'RESEARCH_MAX_SOURCE_READS', 'RESEARCH_MAX_X_SEARCHES']) delete process.env[name];
Object.assign(process.env, { ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'x-signals-test-')), 'accounts'), DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'), ORG_CHART_SOURCE: 'off' });

const { newRun, readAccount } = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const { PAGE_COPY, searchAccountPosts, verifyPageHandles, xLimits, xState } = await import('../lib/x-signals.ts');
const { xSearchSettings } = await import('../lib/x-search.ts');

const domain = 'icons.example.com';
const page = (path) => `https://${domain}${path}`;
// The team page as this server's reader returns it: every name, and none of the icon links under them.
const NAMES = '# Team\n\n### Mira Stone\n\nStaff Engineer\n\n### Barbara Liskov\n\nStaff Software Engineer\n';
// The provider's copy of the same page keeps the links. It also carries a block the page does not have.
const COPY =
  '# Team\n\n### Mira Stone\n\nStaff Engineer\n\n[](https://x.com/mirastone) [](https://github.com/mira)\n\n' +
  '### Barbara Liskov\n\nStaff Software Engineer\n\n[](https://x.com/qq__zz)\n\n' +
  '### Ghost Writer\n\n[](https://x.com/ghostwriter)\n';
const web = new Map([
  [page('/team'), NAMES],
  [page('/about'), '# About\n\n### Mira Stone\n\nStaff Engineer\n'],
  [page('/people'), '# People\n\n### Mira Stone\n\nStaff Engineer\n'],
  [page('/pricing'), '# Pricing\n\nPlans for a group of any size.\n'],
  [page('/leadership'), '# Leadership\n\n### Mira Stone\n\n[X](https://x.com/mirastone)\n\n## Offices\n\nLondon\n'],
]);
const reads = [];
const read = async (url) => {
  reads.push(url);
  if (!web.has(url)) throw new Error('The page returned 404.');
  return { content: web.get(url), url };
};
const copies = [];
let answer = () => ({ markdown: COPY, url: page('/team') });
const copy = async (url) => {
  copies.push(url);
  return answer(url);
};
const deps = { read, copy };
const handles = (list) => list.map((entry) => [entry.handle, entry.person, entry.key]);
const saved = async () => xState(await readAccount(domain)).handles.map((record) => record.handle);

test('a team page read without its links is read again from the provider’s copy, and only its links are taken from there', async () => {
  assert.equal((await research.admitRun(domain, (kind) => newRun(kind, 'agent', 'test model'), 900_000)).admitted, true);

  const first = await verifyPageHandles(domain, page('/team'), deps);
  // The page was asked of the provider once, by the address this server had already checked as the account's.
  assert.deepEqual([reads, copies], [[page('/team')], [page('/team')]]);
  assert.match(first.secondRead, /^This server’s reader returned the page with no link under any name, so the links were read from a second copy of the same page \(Context\.dev, through Deepline\)/);
  // A handle made from the name under which it sits is kept, with where it came from.
  assert.deepEqual([first.company, handles(first.people)], [[], [['mirastone', 'Mira Stone', undefined]]]);
  assert.equal(first.people[0].proof, `${page('/team')} links to it in the block under “Mira Stone”. The link is from a second copy of that page (Context.dev, through Deepline), and the name is on the page as this server read it.`);
  // The copy cannot add a person: a name this server did not read on the page is left out. And the
  // checks on a name are the same as ever: one the account does not hold, with a handle unlike it, waits.
  assert.deepEqual(first.notSaved.map((entry) => [entry.handle, entry.near]), [['ghostwriter', 'Ghost Writer'], ['qq__zz', 'Barbara Liskov']]);
  assert.match(first.notSaved[0].reason, /that name is not on the page as this server read it/);
  assert.match(first.notSaved[1].reason, /is not a name on the account, and the handle does not resemble it/);
  let account = await readAccount(domain);
  const [record] = xState(account).handles;
  assert.deepEqual([record.handle, record.owner, record.person, record.evidence.kind, record.evidence.url, record.evidence.tie, record.evidence.via], ['mirastone', 'person', 'Mira Stone', 'page', page('/team'), 'card', PAGE_COPY.source]);
  assert.equal(account.run.lookups.xPageCopies, 1);

  // Once the account holds the person, the same page ties her handle. Neither reader is asked again.
  await research.resolveAccount(domain);
  await research.findPeople(domain, { question: 'Who are the engineers?', roles: ['Staff Software Engineer'] });
  const again = await verifyPageHandles(domain, page('/team'), deps);
  assert.deepEqual(handles(again.people), [['mirastone', 'Mira Stone', undefined], ['qq__zz', 'Barbara Liskov', 'barbara-liskov']]);
  assert.deepEqual(again.notSaved.map((entry) => entry.handle), ['ghostwriter']);
  account = await readAccount(domain);
  assert.deepEqual([reads.length, copies.length, account.run.lookups.xPageCopies], [1, 1, 1]);
});

test('a copy is asked for only where it can help, and one that was read from another site is not used', async () => {
  // A page whose address does not say it lists people is never copied, and neither is one whose links
  // this server read for itself.
  const pricing = await verifyPageHandles(domain, page('/pricing'), deps);
  assert.deepEqual([pricing.read, pricing.people, pricing.secondRead, copies.length], [true, [], undefined, 1]);
  const leadership = await verifyPageHandles(domain, page('/leadership'), deps);
  assert.deepEqual([handles(leadership.people), leadership.secondRead, copies.length], [[['mirastone', 'Mira Stone', undefined]], undefined, 1]);
  assert.doesNotMatch(leadership.people[0].proof, /second copy/);

  // The provider says it ended up reading another site. Nothing from that answer is used.
  answer = () => ({ markdown: COPY, url: 'https://elsewhere.example.org/team' });
  const before = await saved();
  const moved = await verifyPageHandles(domain, page('/about'), deps);
  assert.deepEqual([moved.read, moved.company, moved.people, moved.notSaved, copies.length], [true, [], [], [], 2]);
  assert.match(moved.secondRead, /answered for https:\/\/elsewhere\.example\.org\/team, which is not a page on icons\.example\.com/);
  assert.deepEqual(await saved(), before);

  // A run asks for only so many copies. After that the page is read by this server alone.
  answer = () => ({ markdown: COPY });
  const capped = await verifyPageHandles(domain, page('/people'), deps);
  assert.deepEqual([capped.people, copies.length, (await readAccount(domain)).run.lookups.xPageCopies], [[], xLimits.pageCopies, xLimits.pageCopies]);
  assert.match(capped.secondRead, /This run has already asked for 2 such copies\.$/);

  // A page on anyone else's site is refused before anything is read or copied.
  const outside = await verifyPageHandles(domain, 'https://elsewhere.example.org/team', deps);
  assert.deepEqual([outside.read, copies.length, reads.includes('https://elsewhere.example.org/team')], [false, 2, false]);
  assert.match(outside.error, /Only a page on icons\.example\.com itself/);
});

// ---------------------------------------------------------------- Searching
// xAI and X's embed service, as stand-ins: xAI answers with whatever `xai.answer` is set to, and X
// returns a post by its id, under whoever really wrote it.
const KEY = ['xai', 'value', 'for', 'this', 'test'].join('-');
const NOW = new Date('2026-12-08T15:00:00Z');
const idAt = (iso) => ((BigInt(Date.parse(iso)) - 1288834974657n) << 22n).toString();
const cite = (...ids) => ids.map((id) => `https://x.com/i/status/${id}`);
const said = (leads) => [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify({ leads }), annotations: [] }] }];
const answering = (output, citations) => () => Response.json({ status: 'completed', error: null, output, citations, usage: { num_server_side_tools_used: 2, server_side_tool_usage_details: { x_search_calls: 2 } } });
const posts = new Map();
const xai = { calls: [], answer: answering(said([]), []) };
const http = async (address, init = {}) => {
  const url = new URL(address);
  if (url.host === 'api.x.ai') {
    const body = JSON.parse(init.body);
    xai.calls.push(body.tools[0].allowed_x_handles);
    return xai.answer(body, init);
  }
  assert.equal(url.host, 'publish.twitter.com', 'no other host is asked directly');
  const id = new URL(url.searchParams.get('url')).pathname.split('/').at(-1);
  const post = posts.get(id);
  if (!post) return new Response('{}', { status: 404 });
  return Response.json({ author_name: post.name, author_url: 'https://twitter.com/' + post.handle, html: `<blockquote class="twitter-tweet"><p lang="en" dir="ltr">${post.text}</p>&mdash; ${post.name} (@${post.handle}) <a href="https://twitter.com/${post.handle}/status/${id}">November 20, 2026</a></blockquote>` });
};

test('a search covers the buying group by default, says who it could not cover, and keeps what one failed request still returned', async () => {
  const account = 'posts.example.com';
  const team = `https://${account}/team`;
  web.set(team, '# Team\n\n### Ada Lovelace\n\n[X](https://x.com/ada_builds)\n\n### Barbara Liskov\n\n[X](https://x.com/barbaraliskov)\n\n### Mira Stone\n\n[X](https://x.com/mirastone)\n\n## Company\n\n[Docs](/docs) [X](https://x.com/postshq)\n');
  assert.equal((await research.admitRun(account, (kind) => newRun(kind, 'agent', 'test model'), 900_000)).admitted, true);
  await research.resolveAccount(account);
  // Ada and Grace are published to the buying group. Barbara is on the account and not published.
  await research.findPeople(account, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  for (const key of ['ada-lovelace', 'grace-hopper']) await research.publishPerson(account, { key, relevance: 'Returned by a role search for engineering.' });
  await research.findPeople(account, { question: 'Who are the engineers?', roles: ['Staff Software Engineer'] });
  const found = await verifyPageHandles(account, team, deps);
  assert.deepEqual([found.company.map((entry) => entry.handle), handles(found.people)], [['postshq'], [['ada_builds', 'Ada Lovelace', 'ada-lovelace'], ['barbaraliskov', 'Barbara Liskov', 'barbara-liskov'], ['mirastone', 'Mira Stone', undefined]]]);
  assert.deepEqual(found.verified.map((entry) => [entry.handle, entry.buyingGroup]), [['postshq', undefined], ['ada_builds', true], ['barbaraliskov', undefined], ['mirastone', undefined]]);

  const search = (input) => searchAccountPosts(account, { query: 'moving off Java 8, what is left', ...input }, { read, http, env: { XAI_API_KEY: KEY }, now: NOW, sleep: async () => {} });
  const [mine, thread] = [idAt('2026-11-20T10:00:00Z'), idAt('2026-11-18T09:00:00Z')];
  posts.set(mine, { handle: 'ada_builds', name: 'Ada L.', text: 'We moved 40 services off Java 8 and the last 12 services are the hard ones.' });
  posts.set(thread, { handle: 'someone_else', name: 'Someone Else', text: 'A post in the same thread, written by somebody else entirely.' });
  const lead = (handle, id, postedOn, passage) => ({ handle, post_url: `https://x.com/${handle}/status/${id}`, posted_on: postedOn, is_reply: true, passage, reading: 'What the search makes of it.' });
  xai.answer = answering(said([lead('ada_builds', mine, '2026-11-20', 'the last 12 services are the hard ones'), lead('postshq', thread, '2026-11-18', 'A post in the same thread, written by somebody else entirely.')]), cite(mine, thread));

  // With no handles named, the company's own account and the published people are searched, in one
  // request. Everyone else the team page lists waits to be named.
  const first = await search();
  assert.deepEqual(xai.calls, [['postshq', 'ada_builds']]);
  assert.deepEqual([first.status, first.lookup, first.allowance], ['found', 'confirmed', { allowed: 6, used: 1 }]);
  assert.deepEqual(first.coverage, {
    searched: [{ handle: 'postshq', whose: 'the company’s own account' }, { handle: 'ada_builds', whose: 'Ada Lovelace' }],
    noHandle: [{ key: 'grace-hopper', name: 'Grace Hopper' }],
    notAsked: [{ handle: 'barbaraliskov', whose: 'Barbara Liskov' }, { handle: 'mirastone', whose: 'Mira Stone' }],
    note: 'No X handle is verified for Grace Hopper, so their posts were not searched. That is a gap in what could be checked, not a sign that they have not posted.',
  });
  // The post is X's own: its words, and the account X shows it on. A post X shows on another account is left out.
  const [source] = first.sources;
  assert.equal(first.sources.length, 1);
  assert.deepEqual(
    [source.kind, source.url, source.date, source.passage, source.text, source.relation, source.link, source.author],
    ['reply', `https://x.com/ada_builds/status/${mine}`, '2026-11-20', 'the last 12 services are the hard ones', 'We moved 40 services off Java 8 and the last 12 services are the hard ones.', 'employee_statement', 'cited', { name: 'Ada Lovelace', handle: 'ada_builds', shownAs: 'Ada L.', key: 'ada-lovelace', proof: `${team} links to it in the block under “Ada Lovelace”.` }],
  );
  assert.match(first.leftOut[0].reason, /^X shows this post on @someone_else’s account, not @postshq’s\./);
  // The same question again is the saved answer, and xAI is not asked twice.
  const again = await search({ query: 'Moving off Java 8: what is left?' });
  assert.deepEqual([typeof again.repeated, again.sources.length, again.allowance.used, xai.calls.length], ['string', 1, 1, 1]);

  // An answer with no list in it still cites the posts its search returned. The one X shows on a handle
  // that was searched is handed on, marked as nobody's choice, and the failure stays on the result.
  const [hers, stranger] = [idAt('2026-11-25T10:00:00Z'), idAt('2026-11-24T10:00:00Z')];
  posts.set(hers, { handle: 'mirastone', name: 'Mira Stone', text: 'Trying a coding agent on our build pipeline this week.' });
  posts.set(stranger, { handle: 'someone_else', name: 'Someone Else', text: 'Not one of the accounts that were searched.' });
  xai.answer = answering([{ type: 'custom_tool_call', name: 'x_semantic_search', status: 'completed' }], cite(stranger, hers));
  const partial = await search({ handles: ['mirastone', 'barbaraliskov'] });
  assert.deepEqual(xai.calls.at(-1), ['mirastone', 'barbaraliskov']);
  assert.deepEqual([partial.status, partial.lookup, partial.allowance.used], ['found', 'confirmed', 2]);
  assert.deepEqual(partial.sources.map((post) => [post.url, post.link, post.reading, post.passage, 'kind' in post, post.author.name]), [[`https://x.com/mirastone/status/${hers}`, 'retrieved', '', 'Trying a coding agent on our build pipeline this week.', false, 'Mira Stone']]);
  assert.deepEqual(partial.notSearched.map((one) => one.handles), [['mirastone', 'barbaraliskov']]);
  assert.match(partial.notSearched[0].reason, /^xAI answered without the list of posts this search asks for.* It held 0 messages with 0 characters of text, after 1 search step/);
  assert.deepEqual(partial.leftOut, [{ reason: '1 the search retrieved, on accounts that were not searched.' }]);
  assert.deepEqual(partial.coverage.searched.map((entry) => entry.handle), ['barbaraliskov', 'mirastone']);

  // A search xAI does not finish in time is an error with its reason, never “no hits”. Its place is
  // given up, so it can be asked again, and what it cost stays counted.
  xai.answer = (body, init) =>
    new Promise((resolve, reject) => {
      const hold = setTimeout(resolve, 5000);
      init.signal.addEventListener('abort', () => (clearTimeout(hold), reject(init.signal.reason)));
    });
  xSearchSettings.timeoutMs = 20;
  try {
    const late = await search({ handles: ['barbaraliskov'] });
    assert.deepEqual([late.status, late.code, late.allowance.used, late.coverage.searched], ['error', 'timeout', 3, [{ handle: 'barbaraliskov', whose: 'Barbara Liskov' }]]);
    assert.match(late.detail, /^xAI did not finish this search within \d+ seconds\.$/);
  } finally {
    xSearchSettings.timeoutMs = 120_000;
  }
  const record = await readAccount(account);
  assert.deepEqual(xState(record).searches.map((one) => [one.handles, one.outcome?.status]), [[['postshq', 'ada_builds'], 'found'], [['mirastone', 'barbaraliskov'], 'found']]);
  const steps = record.run.steps.filter((step) => step.label.startsWith('Search posts by'));
  assert.deepEqual(steps.map((step) => [step.label, step.status]), [['Search posts by @postshq, @ada_builds', 'done'], ['Search posts by @mirastone, @barbaraliskov', 'done'], ['Search posts by @barbaraliskov', 'failed']]);
  assert.match(steps[1].detail, /^1 post returned by X under a verified handle in \d+ seconds\. 1 request did not complete: xAI answered without the list/);

  // An account whose verified handles are all outside the buying group searches nobody unasked.
  const before = xai.calls.length;
  const nobody = await searchAccountPosts(domain, { query: 'moving off Java 8, what is left' }, { read, http, env: { XAI_API_KEY: KEY }, now: NOW });
  assert.deepEqual([nobody.status, nobody.code, xai.calls.length], ['not_searched', 'no_buying_group_handles', before]);
  assert.match(nobody.detail, /^None of the 2 handles verified for icons\.example\.com is the company’s own or a published buying-group person’s/);
  assert.deepEqual(nobody.coverage.notAsked.map((entry) => entry.handle), ['mirastone', 'qq__zz']);
});

test('the copy is one fixed provider action, asked the way that was verified to keep the links', () => {
  assert.deepEqual([PAGE_COPY.action, PAGE_COPY.timeoutSeconds, xLimits.pageCopies], ['contextdev_get_web_scrape_markdown', 60, 2]);
  const library = readFileSync(fileURLToPath(new URL('../lib/x-signals.ts', import.meta.url)), 'utf8');
  // No credit cap is passed: the CLI refuses one on an atomic action.
  assert.ok(library.includes("runPlay(PAGE_COPY.action, { url, includeLinks: true, useMainContentOnly: false, sourcePreference: ['html-conversion'] }, ['markdown'], { signal, timeoutSeconds: PAGE_COPY.timeoutSeconds })"));
  assert.doesNotMatch(library, /maxCredits/);
});
