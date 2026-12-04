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
const { attachGroupProfiles, findXHandles, PAGE_COPY, PROFILE_SEARCH, searchAccountPosts, verifyPageHandles, xLimits, xState } = await import('../lib/x-signals.ts');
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
  // Ada, Grace and Edsger are published to the buying group. Barbara is on the account and not published.
  await research.findPeople(account, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  await research.findPeople(account, { question: 'Who are the engineers?', roles: ['Staff Software Engineer'] });
  await research.findPeople(account, { question: 'Who runs developer productivity?', roles: ['Head of Developer Productivity'] });
  for (const key of ['ada-lovelace', 'grace-hopper', 'edsger-dijkstra']) await research.publishPerson(account, { key, relevance: 'Returned by a role search for engineering.' });

  // The provider's people index, as a stand-in. It holds two people called Grace Hopper at the company,
  // a profile for Edsger that states no handle, and one for Ada, whom nobody asks about.
  const asked = [];
  const profile = (name, linkedin, slug) => ({ basic_profile: { name }, social_handles: { professional_network_identifier: { profile_url: 'https://www.linkedin.com/in/' + linkedin }, twitter_identifier: { slug } } });
  const profiles = async (input) => {
    asked.push(input);
    return { profiles: [profile('Grace Hopper', 'grace-hopper-2', 'not_her'), profile('Grace Hopper', 'grace-hopper', 'gracehopper'), profile('Edsger Dijkstra', 'edsger-dijkstra', ''), profile('Ada Lovelace', 'ada-lovelace', 'somebody_unasked')] };
  };

  // The tool reads the page and then asks about the published people the page gave no handle for: once,
  // by exact name at the company's own domain. Ada has her handle from the page and is not asked about.
  const found = await findXHandles(account, team, { ...deps, profiles });
  assert.deepEqual([found.company.map((entry) => entry.handle), handles(found.people)], [['postshq'], [['ada_builds', 'Ada Lovelace', 'ada-lovelace'], ['barbaraliskov', 'Barbara Liskov', 'barbara-liskov'], ['mirastone', 'Mira Stone', undefined]]]);
  assert.deepEqual(asked, [
    {
      filters: { op: 'and', conditions: [{ field: 'experience.employment_details.current.company_website_domain', type: '=', value: account }, { field: 'basic_profile.name', type: 'in', value: ['Grace Hopper', 'Edsger Dijkstra'] }] },
      fields: ['basic_profile', 'social_handles'],
      limit: 25,
    },
  ]);
  // Grace's handle comes from the profile that carries her own LinkedIn address, not her namesake's.
  assert.deepEqual(found.profiles, {
    looked: [
      { key: 'grace-hopper', name: 'Grace Hopper', handle: 'gracehopper', outcome: 'The provider’s profile of them states this handle.' },
      { key: 'edsger-dijkstra', name: 'Edsger Dijkstra', outcome: 'The provider’s profile of them states no X handle.' },
    ],
  });
  assert.deepEqual(found.verified.map((entry) => [entry.handle, entry.buyingGroup]), [['postshq', undefined], ['ada_builds', true], ['barbaraliskov', undefined], ['mirastone', undefined], ['gracehopper', true]]);
  assert.equal(found.verified.at(-1).proof, 'A provider’s profile of Grace Hopper states this handle: Crustdata, through Deepline, for https://www.linkedin.com/in/grace-hopper.');

  const search = (input) => searchAccountPosts(account, { query: 'moving off Java 8, what is left', ...input }, { read, http, profiles, env: { XAI_API_KEY: KEY }, now: NOW, sleep: async () => {} });
  const [mine, graces, thread, own] = [idAt('2026-11-20T10:00:00Z'), idAt('2026-11-21T10:00:00Z'), idAt('2026-11-18T09:00:00Z'), idAt('2026-11-19T09:00:00Z')];
  posts.set(mine, { handle: 'ada_builds', name: 'Ada L.', text: 'We moved 40 services off Java 8 and the last 12 services are the hard ones.' });
  posts.set(graces, { handle: 'gracehopper', name: 'Grace Hopper', text: 'Hiring two engineers to finish the Java 8 retirement before the summer freeze.' });
  posts.set(thread, { handle: 'someone_else', name: 'Someone Else', text: 'A post in the same thread, written by somebody else entirely.' });
  posts.set(own, { handle: 'postshq', name: 'Example Systems', text: 'Example now ships a faster build cache for every plan.' });
  const lead = (handle, id, postedOn, passage) => ({ handle, post_url: `https://x.com/${handle}/status/${id}`, posted_on: postedOn, is_reply: true, passage, reading: 'What the search makes of it.' });
  const fromPeople = answering(said([lead('ada_builds', mine, '2026-11-20', 'the last 12 services are the hard ones'), lead('gracehopper', graces, '2026-11-21', 'Hiring two engineers to finish the Java 8 retirement')]), cite(mine, graces));
  const fromCompany = answering(said([lead('postshq', thread, '2026-11-18', 'A post in the same thread, written by somebody else entirely.'), lead('postshq', own, '2026-11-19', 'Example now ships a faster build cache')]), cite(thread, own));
  xai.answer = (body, init) => (body.tools[0].allowed_x_handles.includes('postshq') ? fromCompany : fromPeople)(body, init);

  // With no handles named, the published people who have a handle are searched in one request and the
  // company's own account in another, so its posts cannot crowd theirs out. Everyone else the team page
  // lists waits to be named, and nobody's profile is asked for twice in a run.
  const first = await search();
  assert.deepEqual([xai.calls, asked.length], [[['ada_builds', 'gracehopper'], ['postshq']], 1]);
  assert.deepEqual([first.status, first.lookup, first.allowance], ['found', 'confirmed', { allowed: 6, used: 2 }]);
  assert.deepEqual(first.coverage, {
    searched: [{ handle: 'postshq', whose: 'the company’s own account' }, { handle: 'ada_builds', whose: 'Ada Lovelace' }, { handle: 'gracehopper', whose: 'Grace Hopper' }],
    noHandle: [{ key: 'edsger-dijkstra', name: 'Edsger Dijkstra', why: 'The provider’s profile of them states no X handle.' }],
    notAsked: [{ handle: 'barbaraliskov', whose: 'Barbara Liskov' }, { handle: 'mirastone', whose: 'Mira Stone' }],
    note: 'No X handle is verified for Edsger Dijkstra, so their posts were not searched. That is a gap in what could be checked, not a sign that they have not posted.',
  });
  // Each post is X's own: its words, and the account X shows it on. What people wrote comes first, and a
  // post X shows on another account is left out.
  assert.deepEqual(first.sources.map((post) => [post.author.handle, post.link, post.relation]), [['ada_builds', 'cited', 'employee_statement'], ['gracehopper', 'cited', 'employee_statement'], ['postshq', 'cited', undefined]]);
  const [source, graceSource, companySource] = first.sources;
  assert.deepEqual(
    [source.kind, source.url, source.date, source.passage, source.text, source.author],
    ['reply', `https://x.com/ada_builds/status/${mine}`, '2026-11-20', 'the last 12 services are the hard ones', 'We moved 40 services off Java 8 and the last 12 services are the hard ones.', { name: 'Ada Lovelace', handle: 'ada_builds', shownAs: 'Ada L.', key: 'ada-lovelace', proof: `${team} links to it in the block under “Ada Lovelace”.` }],
  );
  assert.deepEqual(graceSource.author, { name: 'Grace Hopper', handle: 'gracehopper', key: 'grace-hopper', proof: 'A provider’s profile of Grace Hopper states this handle: Crustdata, through Deepline, for https://www.linkedin.com/in/grace-hopper.' });
  assert.deepEqual(companySource.author, { name: 'Example Systems', handle: 'postshq', company: true, proof: `${team} links to it, and the handle carries the company’s name.` });
  assert.match(first.leftOut[0].reason, /^X shows this post on @someone_else’s account, not @postshq’s\./);
  // The same question again is the saved answer, and xAI is not asked twice.
  const again = await search({ query: 'Moving off Java 8: what is left?' });
  assert.deepEqual([typeof again.repeated, again.sources.length, again.allowance.used, xai.calls.length, asked.length], ['string', 3, 2, 2, 1]);
  // Asked for the people alone, the company's account is left out of the search altogether.
  const people = await search({ scope: 'people', query: 'which coding agents does the team use day to day' });
  assert.deepEqual([xai.calls.at(-1), xai.calls.length, people.allowance.used], [['ada_builds', 'gracehopper'], 3, 3]);
  assert.deepEqual([people.sources.map((post) => post.author.handle), people.coverage.notAsked.map((entry) => entry.handle)], [['ada_builds', 'gracehopper'], ['postshq', 'barbaraliskov', 'mirastone']]);

  // An answer with no list in it still cites the posts its search returned. The one X shows on a handle
  // that was searched is handed on, marked as nobody's choice, and the failure stays on the result.
  const [hers, stranger] = [idAt('2026-11-25T10:00:00Z'), idAt('2026-11-24T10:00:00Z')];
  posts.set(hers, { handle: 'mirastone', name: 'Mira Stone', text: 'Trying a coding agent on our build pipeline this week.' });
  posts.set(stranger, { handle: 'someone_else', name: 'Someone Else', text: 'Not one of the accounts that were searched.' });
  xai.answer = answering([{ type: 'custom_tool_call', name: 'x_semantic_search', status: 'completed' }], cite(stranger, hers));
  const partial = await search({ handles: ['mirastone', 'barbaraliskov'] });
  assert.deepEqual(xai.calls.at(-1), ['mirastone', 'barbaraliskov']);
  assert.deepEqual([partial.status, partial.lookup, partial.allowance.used], ['found', 'confirmed', 4]);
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
    assert.deepEqual([late.status, late.code, late.allowance.used, late.coverage.searched], ['error', 'timeout', 5, [{ handle: 'barbaraliskov', whose: 'Barbara Liskov' }]]);
    assert.match(late.detail, /^xAI did not finish this search within \d+ seconds\.$/);
  } finally {
    xSearchSettings.timeoutMs = 120_000;
  }
  const record = await readAccount(account);
  assert.deepEqual(xState(record).searches.map((one) => [one.handles, one.outcome?.status]), [[['ada_builds', 'gracehopper', 'postshq'], 'found'], [['ada_builds', 'gracehopper'], 'found'], [['mirastone', 'barbaraliskov'], 'found']]);
  const steps = record.run.steps.filter((step) => step.label.startsWith('Search posts by'));
  assert.deepEqual(steps.map((step) => [step.label, step.status]), [
    ['Search posts by @ada_builds, @gracehopper, @postshq', 'done'],
    ['Search posts by @ada_builds, @gracehopper', 'done'],
    ['Search posts by @mirastone, @barbaraliskov', 'done'],
    ['Search posts by @barbaraliskov', 'failed'],
  ]);
  assert.match(steps[2].detail, /^1 post returned by X under a verified handle in \d+ seconds\. 1 request did not complete: xAI answered without the list/);
  assert.deepEqual(record.run.steps.filter((step) => step.label.startsWith('Look up X handles')).map((step) => [step.label, step.status, step.detail]), [['Look up X handles on the profiles of 2 buying-group people', 'done', '1 profile with a handle, 1 without']]);

  // An account whose verified handles are all outside the buying group searches nobody unasked.
  const before = xai.calls.length;
  const elsewhere = (input) => searchAccountPosts(domain, { query: 'moving off Java 8, what is left', ...input }, { read, http, profiles, env: { XAI_API_KEY: KEY }, now: NOW });
  const nobody = await elsewhere();
  assert.deepEqual([nobody.status, nobody.code], ['not_searched', 'no_buying_group_handles']);
  assert.match(nobody.detail, /^None of the 2 handles verified for icons\.example\.com is the company’s own or a published buying-group person’s/);
  assert.deepEqual(nobody.coverage.notAsked.map((entry) => entry.handle), ['mirastone', 'qq__zz']);
  assert.deepEqual([(await elsewhere({ scope: 'people' })).code, (await elsewhere({ scope: 'company' })).code, xai.calls.length, asked.length], ['no_people_handles', 'no_company_handle', before, 1]);
});

test('a profile gives a handle only when it is that person’s own, and a group published earlier gains its handles on a refresh', async () => {
  const account = 'profiles.example.com';
  assert.equal((await research.admitRun(account, (kind) => newRun(kind, 'agent', 'test model'), 900_000)).admitted, true);
  await research.resolveAccount(account);
  await research.findPeople(account, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  for (const key of ['ada-lovelace', 'grace-hopper']) await research.publishPerson(account, { key, relevance: 'Returned by a role search for engineering.' });
  const profile = (name, linkedin, slug) => ({ basic_profile: { name }, social_handles: { professional_network_identifier: { profile_url: 'https://www.linkedin.com/in/' + linkedin }, twitter_identifier: { slug } } });
  const asked = [];
  let held = [];
  const profiles = async (input) => {
    asked.push(input.filters.conditions[1].value);
    return { data: { profiles: held } };
  };

  // The only Ada the provider lists is another LinkedIn profile, and Grace's profile states the
  // company's own handle. Neither is kept, a person the provider does not list is said to be unlisted,
  // and nobody is asked about twice in the run.
  held = [profile('Ada Lovelace', 'ada-lovelace-99', 'another_ada'), profile('Grace Hopper', 'grace-hopper', 'profileshq'), profile('Grace Kelly', 'grace-kelly', 'gracekelly')];
  const first = await attachGroupProfiles(account, { profiles });
  assert.deepEqual(first.looked, [
    { key: 'ada-lovelace', name: 'Ada Lovelace', outcome: 'The provider’s profile by that name is a different LinkedIn profile from the one the account holds.' },
    { key: 'grace-hopper', name: 'Grace Hopper', outcome: 'The provider’s profile of them states the company’s own handle, which is not theirs.' },
  ]);
  assert.deepEqual([(await attachGroupProfiles(account, { profiles })).looked, asked, xState(await readAccount(account)).handles], [[], [['Ada Lovelace', 'Grace Hopper']], []]);

  // A refresh is a new run over the same published people. They are asked about again, and what the
  // provider now holds is read the same way: Ada's own profile gives her handle, and a profile held
  // twice with two handles gives none. A server with the source switched off asks nothing.
  await research.settleRun(account, 'completed');
  assert.equal((await research.admitRun(account, (kind) => newRun(kind, 'agent', 'test model'), 900_000)).run.kind, 'refresh');
  assert.deepEqual(await attachGroupProfiles(account, { env: { CRUSTDATA_SIGNALS: 'off' } }), { looked: [], skipped: 'Crustdata, through Deepline is not set up on this server: CRUSTDATA_SIGNALS is off.' });
  held = [profile('Ada Lovelace', 'ada-lovelace', '@Ada_Codes'), profile('Grace Hopper', 'grace-hopper', 'one_grace'), profile('Grace Hopper', 'grace-hopper', 'two_grace')];
  const second = await attachGroupProfiles(account, { profiles });
  assert.deepEqual(second.looked, [
    { key: 'ada-lovelace', name: 'Ada Lovelace', handle: 'Ada_Codes', outcome: 'The provider’s profile of them states this handle.' },
    { key: 'grace-hopper', name: 'Grace Hopper', outcome: 'The provider holds this profile more than once, with different X handles.' },
  ]);
  const record = await readAccount(account);
  assert.deepEqual(
    xState(record).handles.map((entry) => [entry.handle, entry.owner, entry.person, entry.evidence]),
    [['Ada_Codes', 'person', 'Ada Lovelace', { kind: 'profile', provider: 'Crustdata, through Deepline', person: 'ada-lovelace', profileUrl: 'https://www.linkedin.com/in/ada-lovelace' }]],
  );
  assert.deepEqual(xState(record).profiles.map((lookup) => [lookup.key, lookup.runId === record.run.id, lookup.handle]), [['ada-lovelace', true, 'Ada_Codes'], ['grace-hopper', true, undefined]]);
  assert.equal(asked.length, 2);
});

test('the copy is one fixed provider action, asked the way that was verified to keep the links', () => {
  assert.deepEqual([PAGE_COPY.action, PAGE_COPY.timeoutSeconds, xLimits.pageCopies], ['contextdev_get_web_scrape_markdown', 60, 2]);
  const library = readFileSync(fileURLToPath(new URL('../lib/x-signals.ts', import.meta.url)), 'utf8');
  // No credit cap is passed: the CLI refuses one on an atomic action.
  assert.ok(library.includes("runPlay(PAGE_COPY.action, { url, includeLinks: true, useMainContentOnly: false, sourcePreference: ['html-conversion'] }, ['markdown'], { signal, timeoutSeconds: PAGE_COPY.timeoutSeconds })"));
  assert.doesNotMatch(library, /maxCredits/);
  // The buying group's profiles are one fixed action too, read for one field and no other.
  assert.deepEqual([PROFILE_SEARCH.action, PROFILE_SEARCH.namesPerRequest], ['crustdata_v3_person_search', 5]);
  assert.ok(library.includes("runPlay(PROFILE_SEARCH.action, input, ['profiles'], { signal, timeoutSeconds: PROFILE_SEARCH.timeoutSeconds })"));
  assert.deepEqual([...new Set([...library.matchAll(/social_handles\?\.(\w+)/g)].map((match) => match[1]))].sort(), ['professional_network_identifier', 'twitter_identifier']);
  // The specialist's tools reach these operations and nothing else: no tool takes a handle from a model.
  const tool = (name) => readFileSync(fileURLToPath(new URL(`../agent/subagents/signals/tools/${name}.ts`, import.meta.url)), 'utf8');
  assert.ok(tool('find_x_handles').includes('execute: ({ domain, url }, ctx) => findXHandles(domain, url, signalDeps(ctx)),'));
  assert.ok(tool('search_x_posts').includes('await searchAccountPosts(domain, { query, scope, handles }, signalDeps(ctx))'));
});
