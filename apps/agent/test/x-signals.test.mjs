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
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'RESEARCH_MODEL', 'DEEPLINE_STUB_FAIL', 'THE_ORG_API_KEY', 'XAI_API_KEY', 'RESEARCH_MAX_SOURCE_READS', 'RESEARCH_MAX_X_SEARCHES', 'PROFILE_LOOKUP_MCP_URL', 'PROFILE_LOOKUP_MCP_TOKEN', 'RESEARCH_MAX_PROFILE_LOOKUPS']) delete process.env[name];
Object.assign(process.env, { ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'x-signals-test-')), 'accounts'), DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'), ORG_CHART_SOURCE: 'off' });

const { newRun, readAccount, updateAccount } = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const { attachGroupProfiles, attachProfileHandle, findXHandles, keepHandles, PAGE_COPY, PROFILE_SEARCH, searchAccountPosts, verifyPageHandles, xLabel, xLimits, xSearchAllowance, xState } = await import('../lib/x-signals.ts');
const { groupOnX, surveysOwed } = await import('../lib/x-coverage.ts');
const { discoverGroupProfiles, discoveryLimits, PROFILE_MCP } = await import('../lib/x-discovery.ts');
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
// A handle verified for a person on an independent public page, saved as the public check of a candidate
// saves one (test/x-authorship.test.mjs holds that check). A provider's profile alone verifies nothing.
const verifyFor = (site, key, name, handle) =>
  updateAccount(site, (record) => void keepHandles(record, [{ handle, owner: 'person', person: name, evidence: { kind: 'anchor', url: 'https://github.com/' + key, anchor: 'GitHub profile', shown: `${name} gives x.com/${handle} as their X account.`, person: key } }]));
const PROFILE_STATES = 'The provider’s profile of them states an X handle. That is a candidate and no more: it is not searched, and no post is read as theirs on its word, until something independent confirms it. check_x_candidates makes that check.';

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
  // Grace's candidate comes from the profile that carries her own LinkedIn address, not her namesake's.
  // It is a candidate and no more: the answer says she holds one and not what it is, and it is not
  // among the verified handles.
  assert.deepEqual(found.profiles, {
    looked: [
      { key: 'grace-hopper', name: 'Grace Hopper', candidate: true, outcome: PROFILE_STATES },
      { key: 'edsger-dijkstra', name: 'Edsger Dijkstra', outcome: 'The provider’s profile of them states no X handle.' },
    ],
  });
  assert.deepEqual(found.verified.map((entry) => [entry.handle, entry.buyingGroup]), [['postshq', undefined], ['ada_builds', true], ['barbaraliskov', undefined], ['mirastone', undefined]]);
  assert.deepEqual(found.candidates.map((entry) => [entry.key, entry.name]), [['grace-hopper', 'Grace Hopper']]);
  assert.match(found.candidates[0].note, /It is a candidate and no more: it is not searched, and no post is read as theirs on its word\./);
  assert.equal(JSON.stringify(found).includes('gracehopper'), false);
  // It is kept on the record with the provider it came from, so that it can be checked later.
  const candidate = xState(await readAccount(account)).handles.at(-1);
  assert.deepEqual([candidate.handle, candidate.evidence], ['gracehopper', { kind: 'profile', provider: 'Crustdata, through Deepline', person: 'grace-hopper', profileUrl: 'https://www.linkedin.com/in/grace-hopper' }]);

  const search = (input) => searchAccountPosts(account, { query: 'moving off Java 8, what is left', ...input }, { read, http, profiles, env: { XAI_API_KEY: KEY }, now: NOW, sleep: async () => {} });
  // A candidate cannot be searched, even by name, and asking for it costs nothing.
  const tooEarly = await search({ handles: ['gracehopper'] });
  assert.deepEqual([tooEarly.status, tooEarly.code, tooEarly.allowance.used, xai.calls.length], ['not_searched', 'unverified_handles', 0, 0]);
  assert.match(tooEarly.coverage.noHandle.find((person) => person.key === 'grace-hopper').why, /^A provider’s profile of them states an X handle, and nothing independent confirms it yet\. It is a candidate and no more/);
  // The public check then confirms it on a page of its own. The page becomes the evidence, and the
  // provider that first suggested the handle stays beside it.
  await verifyFor(account, 'grace-hopper', 'Grace Hopper', 'gracehopper');
  const confirmed = xState(await readAccount(account)).handles.at(-1);
  assert.deepEqual([confirmed.handle, confirmed.evidence.kind, confirmed.suggested.by, confirmed.suggested.at], ['gracehopper', 'anchor', 'Crustdata, through Deepline', candidate.verifiedAt]);
  const GRACE_PROOF = 'An independent public page ties this handle to Grace Hopper: https://github.com/grace-hopper (GitHub profile). A provider’s profile (Crustdata, through Deepline) suggested the handle, which by itself would not have been enough.';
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
  assert.deepEqual([first.status, first.lookup, first.allowance], ['found', 'confirmed', { allowed: 12, used: 2 }]);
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
  assert.deepEqual(graceSource.author, { name: 'Grace Hopper', handle: 'gracehopper', key: 'grace-hopper', proof: GRACE_PROOF });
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

// The account of the test above, as it left it: five of the run's twelve search requests used, Ada and
// Grace published with a verified handle, Edsger published with none, and the company's own account.
test('a survey asks for no topic and reads each person by themselves, and a later one reads only who has not been read', async () => {
  const account = 'posts.example.com';
  // Nobody is left to look up, so the provider's index is not asked again.
  const profiles = async () => assert.fail('every published person was asked about already');
  const survey = (input = {}, env = {}) => searchAccountPosts(account, input, { read, http, profiles, env: { XAI_API_KEY: KEY, ...env }, now: NOW, sleep: async () => {} });
  const lead = (handle, id, postedOn, passage) => ({ handle, post_url: `https://x.com/${handle}/status/${id}`, posted_on: postedOn, is_reply: false, passage, reading: 'What the search makes of it.' });
  const [adas, edsgers, miras] = [idAt('2026-12-01T10:00:00Z'), idAt('2026-12-03T10:00:00Z'), idAt('2026-12-04T10:00:00Z')];
  posts.set(adas, { handle: 'ada_builds', name: 'Ada L.', text: 'Rewriting the nightly export so that it resumes after a crash. The retry path is still to do.' });
  posts.set(edsgers, { handle: 'edsger_d', name: 'Edsger Dijkstra', text: 'Still moving the build scripts off the old runner, forty jobs to go.' });
  posts.set(miras, { handle: 'mirastone', name: 'Mira Stone', text: 'Our flaky test queue doubled this month and nobody owns it yet.' });
  assert.equal(xSearchAllowance({}), 12);

  // Ada wrote about her work, on a subject nobody asked about. Grace wrote nothing about hers.
  const sent = [];
  xai.answer = (body, init) => {
    sent.push(body);
    return (body.tools[0].allowed_x_handles[0] === 'ada_builds' ? answering(said([lead('ada_builds', adas, '2026-12-01', 'The retry path is still to do.')]), cite(adas)) : answering(said([]), []))(body, init);
  };
  let mark = xai.calls.length;
  const first = await survey();
  // One request for each person, and none for the company's account, which is read only when asked for.
  assert.deepEqual(xai.calls.slice(mark).map((handles) => handles.join()).sort(), ['ada_builds', 'gracehopper']);
  // The search model is given no topic and is told there is none, and asked for eight posts a person.
  for (const body of sent) {
    assert.match(body.input[0].content, /there is no topic to search for/);
    assert.match(body.input[0].content, /copied word for word/);
    assert.match(body.input[1].content, /Looking for: what each account wrote about its own work\. No topic is given\.\nReturn at most 8 posts\.$/);
  }
  assert.deepEqual([first.survey, first.status, first.allowance, first.window], [true, 'found', { allowed: 12, used: 7 }, { from: '2026-09-08', to: '2026-12-09' }]);
  assert.equal(first.detail, '2 accounts read: 1 with posts about their own work and 1 with none in the window.');
  assert.deepEqual(first.accounts.map((one) => [one.handle, one.whose, one.key, one.status, one.posts, one.saved]), [['ada_builds', 'Ada Lovelace', 'ada-lovelace', 'found', 1, undefined], ['gracehopper', 'Grace Hopper', 'grace-hopper', 'no_hits', 0, undefined]]);
  assert.match(first.accounts[1].detail, /found no post by @gracehopper, written on or after 2026-09-08 and before 2026-12-09, about their own work\.$/);
  // The post is X's own words under her verified handle, as for any search.
  assert.deepEqual(first.sources.map((post) => [post.url, post.passage, post.author.key, post.relation, post.link]), [[`https://x.com/ada_builds/status/${adas}`, 'The retry path is still to do.', 'ada-lovelace', 'employee_statement', 'cited']]);
  assert.match(first.note, /^No topic was asked for\./);
  assert.deepEqual([first.coverage.searched.map((entry) => entry.handle), first.coverage.noHandle.map((person) => person.key), first.coverage.notAsked.map((entry) => entry.handle)], [['ada_builds', 'gracehopper'], ['edsger-dijkstra'], ['postshq', 'barbaraliskov', 'mirastone']]);
  // Everybody with no handle has been asked about, and everybody with a handle has been read. This
  // server is not set up for the separate professional profile lookup, so nobody is owed it.
  const reached = async () => groupOnX(await readAccount(account), { XAI_API_KEY: KEY });
  assert.deepEqual(await reached(), {
    people: [
      { key: 'ada-lovelace', name: 'Ada Lovelace', handle: true, handleLookup: 'has_handle', discovery: 'not_configured', postsRead: true },
      { key: 'grace-hopper', name: 'Grace Hopper', handle: true, handleLookup: 'has_handle', discovery: 'not_configured', postsRead: true },
      { key: 'edsger-dijkstra', name: 'Edsger Dijkstra', handle: false, handleLookup: 'asked', discovery: 'not_configured', postsRead: false },
    ],
    handleNotLookedUp: [],
    // Nobody holds a candidate that is still to be checked: Grace's was confirmed.
    candidatesUnchecked: [],
    discoveryNotMade: [],
    discoveryRetryable: [],
    discoveryStillOpen: [],
    postsNotRead: [],
    // Both empty surveys here showed a search behind them, so nobody is unconfirmed.
    postsUnconfirmed: [],
    discoveryPass: { configured: false, allowance: { allowed: 12, used: 0, left: 12 } },
  });

  // A provider's profile then states a handle for Edsger. That is a candidate: he still has no handle,
  // nothing is owed a survey, and the record says the public check is still to be made for him.
  assert.equal((await attachProfileHandle(account, { person: 'edsger-dijkstra', handle: 'edsger_d', provider: 'A provider' })).attached, true);
  const held = await reached();
  assert.deepEqual([held.people[2], held.postsNotRead, held.candidatesUnchecked], [{ key: 'edsger-dijkstra', name: 'Edsger Dijkstra', handle: false, handleLookup: 'candidate', discovery: 'not_configured', postsRead: false }, [], ['Edsger Dijkstra']]);
  assert.match(held.note, /^A provider’s profile states an X handle for them, which nothing independent has confirmed, and it has not been checked against public pages in this run: Edsger Dijkstra\. It is a candidate, not a handle: check_x_candidates makes the check/);
  const unread = await survey();
  assert.deepEqual([unread.accounts.map((one) => one.handle), unread.coverage.noHandle.map((person) => person.key), xai.calls.length], [['ada_builds', 'gracehopper'], ['edsger-dijkstra'], mark + 2]);
  // Edsger's handle is verified after the survey was made. The record says his posts are unread, and the
  // next survey asks for him alone: the two already read are handed back and cost nothing.
  await verifyFor(account, 'edsger-dijkstra', 'Edsger Dijkstra', 'edsger_d');
  const late = await reached();
  assert.deepEqual([late.handleNotLookedUp, late.postsNotRead], [[], ['Edsger Dijkstra']]);
  assert.equal(late.note, 'With a verified handle whose posts no survey of this run has read: Edsger Dijkstra. search_x_posts with no `query` reads only the accounts it has not read.');
  xai.answer = answering(said([lead('edsger_d', edsgers, '2026-12-03', 'off the old runner, forty jobs to go')]), cite(edsgers));
  mark = xai.calls.length;
  const second = await survey();
  assert.deepEqual(xai.calls.slice(mark), [['edsger_d']]);
  assert.deepEqual(second.accounts.map((one) => [one.handle, one.status, one.posts, one.saved]), [['ada_builds', 'found', 1, true], ['gracehopper', 'no_hits', 0, true], ['edsger_d', 'found', 1, undefined]]);
  assert.deepEqual([second.status, second.sources.map((post) => post.author.key), second.allowance.used, second.coverage.noHandle], ['found', ['ada-lovelace', 'edsger-dijkstra'], 8, []]);
  assert.deepEqual((await reached()).postsNotRead, []);
  // With nobody new, a survey asks nothing and spends nothing.
  const third = await survey();
  assert.deepEqual([xai.calls.length, third.allowance.used, third.accounts.map((one) => one.saved)], [mark + 1, 8, [true, true, true]]);

  // The company's own account is read when it is asked for, and “nothing” is said only when every
  // account asked for was read.
  xai.answer = answering(said([]), []);
  const company = await survey({ scope: 'company' });
  assert.deepEqual([xai.calls.at(-1), company.status, company.accounts.map((one) => [one.handle, one.whose, one.status]), company.allowance.used, 'note' in company], [['postshq'], 'no_hits', [['postshq', 'the company’s own account', 'no_hits']], 9, false]);

  // A request that fails has read nobody. It is an error, never “nothing”, and nothing is saved for
  // that account, so asking again asks xAI again.
  xai.answer = () => Response.json({ error: 'Internal error' }, { status: 500 });
  const down = await survey({ handles: ['mirastone'] });
  assert.deepEqual([down.status, down.accounts.map((one) => [one.handle, one.status, one.posts]), down.sources, down.allowance.used], ['error', [['mirastone', 'error', 0]], [], 10]);
  assert.match(down.detail, /^0 accounts read: 0 with posts about their own work and 0 with none in the window\. 1 not read, /);
  assert.match(down.accounts[0].detail, /^xAI’s X Search request returned 500: Internal error, after 2 attempts\.$/);
  xai.answer = answering(said([lead('mirastone', miras, '2026-12-04', 'Our flaky test queue doubled this month')]), cite(miras));
  const retried = await survey({ handles: ['mirastone'] });
  assert.deepEqual([retried.status, retried.accounts.map((one) => [one.handle, one.whose, one.key, one.status, one.posts]), retried.allowance.used], ['found', [['mirastone', 'Mira Stone', undefined, 'found', 1]], 11]);

  // When the run has no request left, an account already read is still handed back, and one that was
  // not is named as not read instead of being passed over in silence.
  mark = xai.calls.length;
  const short = await survey({ handles: ['barbaraliskov', 'mirastone'] }, { RESEARCH_MAX_X_SEARCHES: '11' });
  assert.deepEqual(short.accounts.map((one) => [one.handle, one.status, one.saved]), [['barbaraliskov', 'not_searched', undefined], ['mirastone', 'found', true]]);
  assert.match(short.accounts[0].detail, /^Not read\. A run allows 11 X Search requests, of which 0 were left, /);
  assert.deepEqual([short.status, short.allowance, xai.calls.length], ['found', { allowed: 11, used: 11 }, mark]);

  // Each account's survey is a search of its own on the record, and a step of its own on Activity.
  const record = await readAccount(account);
  assert.deepEqual(xState(record).searches.filter((one) => one.survey).map((one) => `${one.handles.join()}: ${one.outcome?.status}`).sort(), ['ada_builds: found', 'edsger_d: found', 'gracehopper: no_hits', 'mirastone: found', 'postshq: no_hits']);
  // Resolving the company has a step that starts the same way (“Read what Example Systems does”). It
  // is no search of X, so only the steps that name a handle are these.
  const steps = record.run.steps.filter((step) => step.label.startsWith('Read what @'));
  assert.deepEqual(steps.map((step) => `${step.label}: ${step.status}`).sort(), [
    'Read what @ada_builds posted about their work: done',
    'Read what @edsger_d posted about their work: done',
    'Read what @gracehopper posted about their work: done',
    'Read what @mirastone posted about their work: done',
    'Read what @mirastone posted about their work: failed',
    'Read what @postshq posted about their work: done',
  ]);
  // The account agent sees the same standing when it reads the account, so a person the signals research
  // never reached is visible to it.
  const review = await research.reviewAccount(account);
  assert.deepEqual(review.buyingGroupOnX.people.map((person) => [person.key, person.handleLookup, person.discovery, person.postsRead]), [['ada-lovelace', 'has_handle', 'not_configured', true], ['grace-hopper', 'has_handle', 'not_configured', true], ['edsger-dijkstra', 'has_handle', 'not_configured', true]]);
  // A question about one subject is still a search of its own, and is not answered from a survey.
  xai.answer = answering(said([]), []);
  const asked = await searchAccountPosts(account, { query: 'which coding agents does the team use day to day', handles: ['ada_builds'] }, { read, http, profiles, env: { XAI_API_KEY: KEY }, now: NOW });
  assert.deepEqual([asked.status, asked.survey, asked.repeated, xai.calls.at(-1), asked.allowance.used], ['no_hits', undefined, undefined, ['ada_builds'], 12]);
  assert.match(asked.detail, /that bears on this\.$/);
});

// The same account again: Ada, Grace and Edsger each have a verified handle and a finished survey, and
// none of them has been through the separate professional profile lookup. Nothing here makes that lookup:
// its outcomes are written to the record as the lookup saves them, and the record is read.
test('the professional profile lookup is a status of its own, which a verified handle and a finished survey do not stand in for', async () => {
  const account = 'posts.example.com';
  // A server set up for the lookup, by its one trusted address. The token is made up and goes nowhere.
  const lookup = { XAI_API_KEY: KEY, PROFILE_LOOKUP_MCP_URL: PROFILE_MCP.url, PROFILE_LOOKUP_MCP_TOKEN: ['token', 'for', 'this', 'test'].join('-') };
  const reached = async (env = lookup) => groupOnX(await readAccount(account), env);
  const standing = (result) => result.people.map((person) => [person.key, person.handleLookup, person.discovery, person.postsRead]);
  const runId = (await readAccount(account)).run.id;
  const DAY = 86_400_000;
  const outcome = (key, over = {}) => ({ key, runId, at: new Date().toISOString(), outcome: 'kept_existing', email: 'none', tried: [], settled: true, attempts: 1, detail: 'They already had a verified X handle, which stands.', ...over });
  const save = (entries, lookups) =>
    updateAccount(account, (record) => {
      record.x.discovery = entries;
      if (lookups !== undefined) record.run.lookups.xProfileLookups = lookups;
    });

  // Everyone has a handle and was read, and everyone is still owed the lookup.
  const first = await reached();
  assert.deepEqual(standing(first), [['ada-lovelace', 'has_handle', 'not_made', true], ['grace-hopper', 'has_handle', 'not_made', true], ['edsger-dijkstra', 'has_handle', 'not_made', true]]);
  assert.deepEqual(
    [first.discoveryNotMade, first.discoveryRetryable, first.discoveryStillOpen, first.handleNotLookedUp, first.postsNotRead, first.discoveryPass],
    [['Ada Lovelace', 'Grace Hopper', 'Edsger Dijkstra'], [], [], [], [], { configured: true, allowance: { allowed: 12, used: 0, left: 12 } }],
  );
  assert.match(first.note, /^Not yet put through the separate professional profile lookup, .*: Ada Lovelace, Grace Hopper, Edsger Dijkstra\. A verified handle does not stand in for it\. discover_x_profiles makes it for them by itself\.$/);
  // A server that is not set up for the lookup owes it to nobody, and lists nobody for it.
  const off = await reached({ XAI_API_KEY: KEY });
  assert.deepEqual([off.people.map((person) => person.discovery), off.discoveryNotMade, off.discoveryPass.configured, 'note' in off], [['not_configured', 'not_configured', 'not_configured'], [], false, false]);

  // An outcome counts only while it stands. Ada's settled today. Grace's did not finish in this run.
  // Edsger's settled longer ago than an outcome is kept for, which is no outcome.
  await save([outcome('ada-lovelace'), outcome('grace-hopper', { settled: false, outcome: 'lookup_error' }), outcome('edsger-dijkstra', { at: new Date(Date.now() - discoveryLimits.staleMs - DAY).toISOString() })]);
  const second = await reached();
  assert.deepEqual(second.people.map((person) => person.discovery), ['done', 'retry_by_name', 'not_made']);
  assert.deepEqual([second.discoveryNotMade, second.discoveryRetryable, second.discoveryStillOpen], [['Edsger Dijkstra'], [{ key: 'grace-hopper', name: 'Grace Hopper' }], []]);
  assert.match(second.note, /did not finish in this run: Grace Hopper\. discover_x_profiles tries again for a person whose key is given in `retry`\.$/);
  // What stands is theirs on any server. What does not is owed only where the lookup can be made.
  assert.deepEqual((await reached({ XAI_API_KEY: KEY })).people.map((person) => person.discovery), ['done', 'not_configured', 'not_configured']);

  // Grace's lookup has now been tried as often as a run tries one: it is open and cannot be finished, and
  // is never listed as made. One an earlier run left unfinished is taken up again by itself.
  await save([outcome('ada-lovelace'), outcome('grace-hopper', { settled: false, outcome: 'lookup_error', attempts: discoveryLimits.attempts }), outcome('edsger-dijkstra', { settled: false, outcome: 'lookup_error', runId: 'an-earlier-run' })]);
  const third = await reached();
  assert.deepEqual(third.people.map((person) => person.discovery), ['done', 'left_open', 'not_made']);
  assert.deepEqual([third.discoveryNotMade, third.discoveryRetryable, third.discoveryStillOpen], [['Edsger Dijkstra'], [], [{ name: 'Grace Hopper', why: 'Their lookup did not finish, and it has been tried as often as it will be in this run.' }]]);
  assert.match(third.note, /is still open and cannot be finished in this run: Grace Hopper\. Say so\. It was not made, and it is not a sign that they have no profile\./);

  // A member published late, who already has a verified handle from the company's own page. She is owed
  // the lookup like anyone else, and her posts are unread.
  await research.publishPerson(account, { key: 'barbara-liskov', relevance: 'Returned by a role search for engineering.' });
  const fourth = await reached();
  assert.deepEqual(fourth.people.find((person) => person.key === 'barbara-liskov'), { key: 'barbara-liskov', name: 'Barbara Liskov', handle: true, handleLookup: 'has_handle', discovery: 'not_made', postsRead: false });
  assert.deepEqual([[...fourth.discoveryNotMade].sort(), fourth.postsNotRead, fourth.handleNotLookedUp], [['Barbara Liskov', 'Edsger Dijkstra'], ['Barbara Liskov'], []]);
  // The lookup's own round says the same of each person, by the same rule: who the next call takes, and
  // who it leaves. This server is not set up for it here, so it reports and asks nobody.
  const round = await discoverGroupProfiles(account, {}, { read, http, env: { XAI_API_KEY: KEY } });
  const next = Object.fromEntries(round.people.map((person) => [person.key, person.next]));
  assert.deepEqual([round.status, next], ['unavailable', { 'ada-lovelace': 'none', 'grace-hopper': 'none', 'barbara-liskov': 'lookup', 'edsger-dijkstra': 'lookup' }]);
  assert.match(round.people.find((person) => person.key === 'grace-hopper').detail, /It has been tried as often as it will be in this run\.$/);

  // The run allows lookups for so many people. With one left, one of the two is named as still to make
  // and the other as open, with the reason, so nothing reads as finished that is not.
  await save((await readAccount(account)).x.discovery, 11);
  const fifth = await reached();
  assert.deepEqual([fifth.discoveryNotMade.length, fifth.discoveryStillOpen.map((person) => person.name).sort(), fifth.discoveryPass.allowance], [1, [[...fourth.discoveryNotMade].find((name) => !fifth.discoveryNotMade.includes(name)), 'Grace Hopper'].sort(), { allowed: 12, used: 11, left: 1 }]);
  assert.ok(fifth.discoveryStillOpen.some((person) => person.why === 'This run allows profile lookups for 12 people and has none left for them.'));
  // With none left, nobody is listed as still to make.
  await save((await readAccount(account)).x.discovery, 12);
  const sixth = await reached();
  assert.deepEqual([sixth.discoveryNotMade, sixth.discoveryRetryable, sixth.discoveryStillOpen.map((person) => person.name).sort(), sixth.postsNotRead], [[], [], ['Barbara Liskov', 'Edsger Dijkstra', 'Grace Hopper'], ['Barbara Liskov']]);
});

test('a profile lookup the provider did not answer is asked again, twice in a run at most, and is never kept as an answer', async () => {
  const account = 'retry.example.com';
  assert.equal((await research.admitRun(account, (kind) => newRun(kind, 'agent', 'test model'), 900_000)).admitted, true);
  await research.resolveAccount(account);
  await research.findPeople(account, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  for (const key of ['ada-lovelace', 'grace-hopper']) await research.publishPerson(account, { key, relevance: 'Returned by a role search for engineering.' });
  const profile = (name, linkedin, slug) => ({ basic_profile: { name }, social_handles: { professional_network_identifier: { profile_url: 'https://www.linkedin.com/in/' + linkedin }, twitter_identifier: { slug } } });
  const outcome = { asked: 0, fails: true };
  const profiles = async () => {
    outcome.asked++;
    if (outcome.fails) throw new Error('The provider timed out.');
    return { profiles: [profile('Ada Lovelace', 'ada-lovelace', 'ada_codes'), profile('Grace Hopper', 'grace-hopper', '')] };
  };
  const reached = async () => groupOnX(await readAccount(account), {});

  // The provider does not answer. That is said of each person, and it is no answer about either.
  const first = await attachGroupProfiles(account, { profiles });
  assert.deepEqual(first.looked.map((one) => [one.key, one.unfinished, one.handle]), [['ada-lovelace', true, undefined], ['grace-hopper', true, undefined]]);
  assert.match(first.looked[0].outcome, /^The provider could not be asked: The provider timed out\./);
  assert.deepEqual(xState(await readAccount(account)).profiles.map((lookup) => [lookup.key, lookup.unfinished, lookup.attempts]), [['ada-lovelace', true, 1], ['grace-hopper', true, 1]]);
  assert.deepEqual((await reached()).handleNotLookedUp, ['Ada Lovelace', 'Grace Hopper']);

  // So the next call asks again, and what the provider then says replaces the failure.
  outcome.fails = false;
  const second = await attachGroupProfiles(account, { profiles });
  // Ada's profile states a handle, which is saved as her candidate and is not in the answer.
  assert.deepEqual([outcome.asked, second.looked.map((one) => [one.key, one.candidate, one.unfinished]), JSON.stringify(second).includes('ada_codes')], [2, [['ada-lovelace', true, undefined], ['grace-hopper', undefined, undefined]], false]);
  assert.deepEqual(xState(await readAccount(account)).profiles.map((lookup) => [lookup.key, lookup.handle, lookup.unfinished, lookup.attempts]), [['ada-lovelace', 'ada_codes', undefined, undefined], ['grace-hopper', undefined, undefined, undefined]]);
  assert.deepEqual([(await reached()).handleNotLookedUp, (await attachGroupProfiles(account, { profiles })).looked, outcome.asked], [[], [], 2]);

  // A provider that keeps failing is asked twice in a run and then left, until the next run.
  const stuck = 'stuck.example.com';
  assert.equal((await research.admitRun(stuck, (kind) => newRun(kind, 'agent', 'test model'), 900_000)).admitted, true);
  await research.resolveAccount(stuck);
  await research.findPeople(stuck, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  await research.publishPerson(stuck, { key: 'ada-lovelace', relevance: 'Returned by a role search for engineering.' });
  Object.assign(outcome, { asked: 0, fails: true });
  for (let call = 0; call < 3; call++) await attachGroupProfiles(stuck, { profiles });
  assert.deepEqual([outcome.asked, xLimits.profileAttempts, xState(await readAccount(stuck)).profiles.map((lookup) => [lookup.key, lookup.unfinished, lookup.attempts])], [2, 2, [['ada-lovelace', true, 2]]]);
  // It still does not count as a lookup that was made.
  assert.deepEqual(groupOnX(await readAccount(stuck), {}).handleNotLookedUp, ['Ada Lovelace']);
});

test('a profile gives a candidate only when it is that person’s own, and a group published earlier gains its candidates on a refresh', async () => {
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
    { key: 'ada-lovelace', name: 'Ada Lovelace', candidate: true, outcome: PROFILE_STATES },
    { key: 'grace-hopper', name: 'Grace Hopper', outcome: 'The provider holds this profile more than once, with different X handles.' },
  ]);
  const record = await readAccount(account);
  // What is saved is a candidate, with the provider it came from: Ada has no verified handle, and a
  // search has nobody to cover.
  assert.deepEqual([groupOnX(record, {}).people.map((person) => [person.key, person.handle, person.handleLookup]), groupOnX(record, {}).candidatesUnchecked], [[['ada-lovelace', false, 'candidate'], ['grace-hopper', false, 'asked']], ['Ada Lovelace']]);
  const unsearched = await searchAccountPosts(account, { query: 'moving off Java 8, what is left' }, { read, http, profiles, env: { XAI_API_KEY: KEY }, now: NOW });
  assert.deepEqual([unsearched.status, unsearched.code, unsearched.coverage.noHandle.map((person) => person.key)], ['not_searched', 'no_verified_handles', ['ada-lovelace', 'grace-hopper']]);
  assert.deepEqual(
    xState(record).handles.map((entry) => [entry.handle, entry.owner, entry.person, entry.evidence]),
    [['Ada_Codes', 'person', 'Ada Lovelace', { kind: 'profile', provider: 'Crustdata, through Deepline', person: 'ada-lovelace', profileUrl: 'https://www.linkedin.com/in/ada-lovelace' }]],
  );
  assert.deepEqual(xState(record).profiles.map((lookup) => [lookup.key, lookup.runId === record.run.id, lookup.handle]), [['ada-lovelace', true, 'Ada_Codes'], ['grace-hopper', true, undefined]]);
  assert.equal(asked.length, 2);
});

// A fresh account. Ada, Grace and Edsger are published, each with a verified handle, and the company's own
// account is verified too. The stand-in for xAI answers for Ada with a cited post, for Grace with an empty
// list behind which it counts its searches, and for Edsger and the company with an empty list and nothing
// else: no count of searches, no search among its steps, no cited post.
test('an empty answer that shows no search behind it is unconfirmed: kept, not asked twice, and never counted as read', async () => {
  const account = 'unsure.example.com';
  assert.equal((await research.admitRun(account, (kind) => newRun(kind, 'agent', 'test model'), 900_000)).admitted, true);
  await research.resolveAccount(account);
  await research.findPeople(account, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  await research.findPeople(account, { question: 'Who runs developer productivity?', roles: ['Head of Developer Productivity'] });
  for (const key of ['ada-lovelace', 'grace-hopper', 'edsger-dijkstra']) await research.publishPerson(account, { key, relevance: 'Returned by a role search for engineering.' });
  for (const [person, name, handle] of [['ada-lovelace', 'Ada Lovelace', 'ada_builds'], ['grace-hopper', 'Grace Hopper', 'gracehopper'], ['edsger-dijkstra', 'Edsger Dijkstra', 'edsger_d']]) await verifyFor(account, person, name, handle);
  await updateAccount(account, (record) => void keepHandles(record, [{ handle: 'unsurehq', owner: 'account', evidence: { kind: 'page', url: `https://${account}/`, tie: 'site_link', shown: 'X' } }]));

  const adas = idAt('2026-12-05T10:00:00Z');
  posts.set(adas, { handle: 'ada_builds', name: 'Ada L.', text: 'Halfway through moving the billing jobs to the new queue.' });
  const withPost = answering(said([{ handle: 'ada_builds', post_url: `https://x.com/ada_builds/status/${adas}`, posted_on: '2026-12-05', is_reply: false, passage: 'moving the billing jobs to the new queue', reading: 'What the search makes of it.' }]), cite(adas));
  const silent = () => Response.json({ status: 'completed', error: null, output: said([]), citations: [] });
  xai.answer = (body, init) => {
    const asked = body.tools[0].allowed_x_handles;
    return (asked.includes('ada_builds') ? withPost : asked.includes('gracehopper') ? answering(said([]), []) : silent)(body, init);
  };
  // Everybody has a handle, so the provider's index is not asked about anybody.
  const profiles = async () => assert.fail('nobody is left to look up');
  const env = { XAI_API_KEY: KEY };
  const ask = (input = {}) => searchAccountPosts(account, input, { read, http, profiles, env, now: NOW, sleep: async () => {} });
  const reached = async () => groupOnX(await readAccount(account), env);
  const edsgers = (record) => xState(record).searches.find((search) => search.survey && search.handles[0] === 'edsger_d');

  // The survey asks for each person once. Ada was read and wrote about her work. Grace was read and wrote
  // nothing about hers. Edsger was asked for, and nothing shows that X was searched: he is neither.
  let mark = xai.calls.length;
  const first = await ask();
  assert.deepEqual(xai.calls.slice(mark).map((handles) => handles.join()).sort(), ['ada_builds', 'edsger_d', 'gracehopper']);
  assert.deepEqual(first.accounts.map((one) => [one.handle, one.status, one.posts, one.saved]), [['ada_builds', 'found', 1, undefined], ['gracehopper', 'no_hits', 0, undefined], ['edsger_d', 'unconfirmed', 0, undefined]]);
  assert.deepEqual([first.status, first.allowance, xLabel(first)], ['found', { allowed: 12, used: 3 }, '1 post about their work, from 2 of 3 accounts']);
  assert.match(first.detail, /^2 accounts read: 1 with posts about their own work and 1 with none in the window\. 1 asked for and not confirmed as read: xAI answered with no post and nothing in its answer shows that X was searched\./);
  assert.doesNotMatch(first.detail, /not read, for the reason/);
  // A search that ran and found nothing is said as it always was. The other is never said to have run.
  assert.match(first.accounts[1].detail, /^The search ran and found no post by @gracehopper, written on or after 2026-09-08 and before 2026-12-09, about their own work\.$/);
  assert.match(first.accounts[2].detail, /^xAI answered with no post by @edsger_d, written on or after 2026-09-08 and before 2026-12-09, about their own work\. Nothing in its answer shows that X was searched\. So this is an attempt that could not be confirmed, not a search that found nothing/);
  assert.doesNotMatch(first.accounts[2].detail, /The search ran/);
  // He is not among the handles that were searched.
  assert.deepEqual([first.coverage.searched.map((entry) => entry.handle), first.coverage.unconfirmed, first.coverage.notAsked.map((entry) => entry.handle)], [['ada_builds', 'gracehopper'], [{ handle: 'edsger_d', whose: 'Edsger Dijkstra' }], ['unsurehq']]);

  // What is known is kept on the record as it is: asked, answered, and no search shown. Activity says so.
  let record = await readAccount(account);
  const held = edsgers(record).outcome;
  assert.deepEqual([held.status, held.lookup, held.unconfirmed.handles, held.leftOut], ['unconfirmed', 'unknown', ['edsger_d'], []]);
  const step = record.run.steps.find((one) => one.label === 'Read what @edsger_d posted about their work');
  assert.equal(step.status, 'done');
  assert.match(step.detail, /^xAI answered with no post and showed no search behind it in \d+ seconds/);

  // Who the run reached: Edsger's posts are not read, and he is not somebody another survey would read.
  const standing = await reached();
  assert.deepEqual(standing.people.map((person) => [person.key, person.postsRead, person.postsUnconfirmed]), [['ada-lovelace', true, undefined], ['grace-hopper', true, undefined], ['edsger-dijkstra', false, true]]);
  assert.deepEqual([standing.postsNotRead, standing.postsUnconfirmed], [[], ['Edsger Dijkstra']]);
  assert.match(standing.note, /^Asked for in a survey of this run, where xAI answered with no post and nothing in its answer showed that X was searched: Edsger Dijkstra\. .* there is nothing to call for them: say so by name\.$/);

  // The survey made again asks xAI nothing and spends nothing. Edsger is handed back as he was kept.
  mark = xai.calls.length;
  const second = await ask();
  assert.deepEqual([xai.calls.length, second.allowance.used, second.accounts.map((one) => [one.handle, one.status, one.saved])], [mark, 3, [['ada_builds', 'found', true], ['gracehopper', 'no_hits', true], ['edsger_d', 'unconfirmed', true]]]);
  assert.equal(second.accounts[2].detail, first.accounts[2].detail);

  // A question is held to the same rule, and the same question again is the saved answer.
  const question = { query: 'which coding agents does the team use day to day', handles: ['edsger_d'] };
  const asked = await ask(question);
  assert.deepEqual([asked.status, asked.lookup, asked.unconfirmed.handles, asked.allowance.used, 'code' in asked, xLabel(asked)], ['unconfirmed', 'unknown', ['edsger_d'], 4, false, 'The search could not be confirmed']);
  assert.match(asked.detail, /^xAI answered with no post by @edsger_d, written on or after 2026-09-08 and before 2026-12-09, that bears on this\. Nothing in its answer shows that X was searched\./);
  assert.deepEqual([asked.coverage.searched, asked.coverage.unconfirmed], [[], [{ handle: 'edsger_d', whose: 'Edsger Dijkstra' }]]);
  mark = xai.calls.length;
  const again = await ask(question);
  assert.deepEqual([again.status, xai.calls.length, again.allowance.used], ['unconfirmed', mark, 4]);
  assert.match(again.repeated, /^This was already asked of xAI over these handles in this run, and its answer showed no search behind it\./);

  // One request of a question returns a cited post and the other an answer with no search behind it.
  // The post is handed on as ever, and the handles the other request was for are named apart.
  const both = await ask({ query: 'moving the billing jobs, what is left' });
  assert.deepEqual(xai.calls.slice(-2), [['ada_builds', 'gracehopper', 'edsger_d'], ['unsurehq']]);
  assert.deepEqual([both.status, both.lookup, both.sources.map((post) => [post.author.handle, post.link]), both.unconfirmed.handles, both.allowance.used], ['found', 'unknown', [['ada_builds', 'cited']], ['unsurehq'], 6]);
  assert.deepEqual([both.coverage.searched.map((entry) => entry.handle), both.coverage.unconfirmed], [['ada_builds', 'gracehopper', 'edsger_d'], [{ handle: 'unsurehq', whose: 'the company’s own account' }]]);

  // When the only account asked for comes back that way, the survey says so and is not “nothing found”.
  const company = await ask({ scope: 'company' });
  assert.deepEqual([company.status, company.accounts.map((one) => [one.handle, one.status]), 'window' in company, xLabel(company), company.allowance.used], ['unconfirmed', [['unsurehq', 'unconfirmed']], false, 'Nobody’s posts were confirmed as read', 7]);
  assert.match(company.detail, /^0 accounts read: 0 with posts about their own work and 0 with none in the window\. 1 asked for and not confirmed as read: /);

  // A survey saved before this had a status of its own, as “no hits” with a lookup nobody could confirm,
  // is the same evidence and is read the same way. Nothing is asked again for it.
  await updateAccount(account, (saved) => {
    const one = edsgers(saved);
    const { unconfirmed, ...rest } = one.outcome;
    one.outcome = { ...rest, status: 'no_hits', detail: 'The search ran and found no post by @edsger_d. xAI’s answer did not say whether a search ran behind it, so read this as unconfirmed.' };
  });
  mark = xai.calls.length;
  const earlier = await ask();
  assert.deepEqual([earlier.accounts[2].status, earlier.accounts[2].saved, xai.calls.length, (await reached()).postsUnconfirmed], ['unconfirmed', true, mark, ['Edsger Dijkstra']]);
  assert.doesNotMatch(earlier.accounts[2].detail, /The search ran/);
  // One saved with no word on the lookup at all is older than the check. It stays as it was saved.
  await updateAccount(account, (saved) => void delete edsgers(saved).outcome.lookup);
  const oldest = await ask();
  const then = await reached();
  assert.deepEqual([oldest.accounts[2].status, then.people[2].postsRead, then.postsUnconfirmed, xai.calls.length], ['no_hits', true, [], mark]);
});

// A new account with four search requests to its run. Ada has a verified handle, Grace has none yet and
// this server can still make the profile lookup for her, and the company's own account is verified.
test('a request is kept back for each published person still owed a survey, so one whose handle is tied late in a run is still read, within the same allowance', async () => {
  const account = 'held.example.com';
  assert.equal((await research.admitRun(account, (kind) => newRun(kind, 'agent', 'test model'), 900_000)).admitted, true);
  await research.resolveAccount(account);
  await research.findPeople(account, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  for (const key of ['ada-lovelace', 'grace-hopper']) await research.publishPerson(account, { key, relevance: 'Returned by a role search for engineering.' });
  await updateAccount(account, (record) => void keepHandles(record, [{ handle: 'heldhq', owner: 'account', evidence: { kind: 'page', url: `https://${account}/`, tie: 'site_link', shown: 'X → x.com/heldhq' } }]));
  await verifyFor(account, 'ada-lovelace', 'Ada Lovelace', 'ada_builds');
  const env = { XAI_API_KEY: KEY, RESEARCH_MAX_X_SEARCHES: '4', PROFILE_LOOKUP_MCP_URL: PROFILE_MCP.url, PROFILE_LOOKUP_MCP_TOKEN: ['token', 'for', 'this', 'test'].join('-') };
  const profiles = async () => ({ profiles: [] });
  const ask = (input) => searchAccountPosts(account, input, { read, http, profiles, env, now: NOW, sleep: async () => {}, surveysOwed });
  const owed = async () => surveysOwed(await readAccount(account), env).map((person) => [person.key, person.handles]);
  xai.answer = answering(said([]), []);

  // Ada holds a handle nobody has read. Grace holds none, and her lookup is still to be made.
  assert.deepEqual(await owed(), [['ada-lovelace', ['ada_builds']], ['grace-hopper', []]]);
  // Two of the four requests are theirs. A question may spend the other two, and no more.
  const question = (about) => ask({ query: `what the company account said about ${about}`, scope: 'company' });
  assert.deepEqual([(await question('the build cache')).allowance.used, (await question('hiring engineers')).allowance.used], [1, 2]);
  let mark = xai.calls.length;
  const refused = await question('the old runner');
  assert.deepEqual([refused.status, refused.code, refused.allowance, xai.calls.length], ['not_searched', 'allowance_reserved', { allowed: 4, used: 2 }, mark]);
  assert.match(refused.detail, /^This run allows 4 X Search requests and has used 2\. Of the 2 left, 2 are kept for reading what these published people of the buying group posted: Ada Lovelace, Grace Hopper\./);
  // So is a survey of an account outside the buying group: the company's own.
  assert.deepEqual((await ask({ scope: 'company' })).accounts.map((one) => [one.handle, one.status]), [['heldhq', 'not_searched']]);

  // The survey of the people is what the requests are kept for, and spends one on Ada.
  const first = await ask({});
  assert.deepEqual([first.accounts.map((one) => [one.handle, one.status]), first.allowance.used, xai.calls.slice(mark)], [[['ada_builds', 'no_hits']], 3, [['ada_builds']]]);
  // The last one is still Grace's, whose lookup is open.
  assert.deepEqual(await owed(), [['grace-hopper', []]]);
  const still = await question('the old runner');
  assert.deepEqual([still.code, still.allowance.used], ['allowance_reserved', 3]);
  assert.match(still.detail, /Of the 1 left, 1 is kept for reading what these published people of the buying group posted: Grace Hopper\./);

  // Late in the run the profile lookup ties a handle to her, saved as the lookup saves one. The request
  // that was kept is there to read her with.
  const grace = (await readAccount(account)).people['grace-hopper'];
  await updateAccount(
    account,
    (record) =>
      void keepHandles(record, [
        { handle: 'grace_tied', owner: 'person', person: grace.name, evidence: { kind: 'lookup', person: grace.key, linkedinUrl: grace.linkedinUrl, name: grace.name, handle: 'grace_tied', match: { status: 'found', candidates: 1, anchor: 'linkedin_url', linkedin: 'match', name: 'full', flags: [] } } },
      ]),
  );
  assert.deepEqual(await owed(), [['grace-hopper', ['grace_tied']]]);
  mark = xai.calls.length;
  const late = await ask({});
  assert.deepEqual([late.accounts.map((one) => [one.handle, one.key, one.status, one.saved]), late.allowance, xai.calls.slice(mark)], [[['ada_builds', 'ada-lovelace', 'no_hits', true], ['grace_tied', 'grace-hopper', 'no_hits', undefined]], { allowed: 4, used: 4 }, [['grace_tied']]]);
  // Nobody is owed anything now, and the allowance is what stops a further question: four were allowed
  // and four were sent.
  assert.deepEqual([await owed(), (await question('the old runner')).code, xai.calls.length], [[], 'allowance_used', mark + 1]);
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
  // The search is handed who is still owed a survey, by the one place that works out where people stand.
  assert.ok(tool('search_x_posts').includes('await searchAccountPosts(domain, { query, scope, handles }, { ...signalDeps(ctx), surveysOwed })'));
  assert.ok(tool('search_x_posts').includes("import { surveysOwed } from '../../../../lib/x-coverage.ts';"));
  // The lookup's tool reads nobody's posts: it has its own permissions and allowance, and the search has its own.
  assert.doesNotMatch(tool('discover_x_profiles') + readFileSync(fileURLToPath(new URL('../lib/x-discovery.ts', import.meta.url)), 'utf8'), /searchAccountPosts|searchXPosts|xSearches/);
});

// What only the specialist can do is held by what it is told. No test can show that a model follows it:
// that takes a research run.
test('the specialist is told to read people’s posts with no topic first, to sort what they show, and to reach whoever was published late', async () => {
  const text = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
  const guide = text('../agent/subagents/signals/instructions.md');
  // The people lane starts without a topic, and the specialist chooses between the two ways of asking.
  assert.match(guide, /Start that lane without a topic/);
  assert.match(guide, /\*\*A survey\*\*, with no `query`, reads what each person wrote about their own work/);
  assert.match(guide, /\*\*A question\*\*, with a `query`, searches by meaning for posts that bear on one thing/);
  assert.match(guide, /Which you use, and when, is yours to decide from what you have learned so far/);
  assert.match(guide, /A question that finds nothing has shown only that nobody wrote about that one thing/);
  // What a person's posts are good for comes after the test of a finding, which it does not loosen.
  const sorting = guide.indexOf('## What a person’s own posts are good for');
  assert.ok(sorting > guide.indexOf('## What makes a signal') && sorting < guide.indexOf('## Publishing'));
  for (const kind of [/\*\*Work they still have to carry\.\*\*/, /\*\*A tool in their own hands\.\*\*/, /\*\*What they work on, and no more\.\*\*/, /\*\*Nothing about the work\.\*\*/]) assert.match(guide, kind);
  assert.match(guide, /Put it to the three questions above like any other source/);
  assert.match(guide, /Do not publish a finding so as to have something to show for a person/);
  assert.match(guide, /For each published person whose posts were read, add one line on what they write about working on/);
  // Whoever is published while it works is reached before it finishes, and after it when need be.
  assert.match(guide, /So after that last call, run the survey once more/);
  assert.match(guide, /If `handleNotLookedUp`, `discoveryNotMade` or `postsNotRead` names anyone/);
  assert.match(guide, /## A follow-up for people published late\n\n.*Do not run the pass again/);
  // The professional profile lookup is owed to everyone, a verified handle does not stand in for it, and
  // one that is open is never reported as made.
  assert.match(guide, /also one who already has a verified handle and whose posts you have read: a handle does not stand in for it/);
  assert.match(guide, /If `discoveryRetryable` names anyone, their lookup did not finish\. Call `discover_x_profiles` once with their keys in `retry`/);
  assert.match(guide, /Never report that lookup as made, and never as a sign that they have no profile/);
  assert.match(guide, /When `discoveryPass` says the lookup is not set up on this server, nobody is owed it/);
  assert.match(guide, /Call `discover_x_profiles` for whoever is under `discoveryNotMade`, which includes a person who already has a verified handle/);
  const root = text('../agent/instructions.md');
  assert.match(root, /When `handleNotLookedUp`, `discoveryNotMade`, `discoveryRetryable` or `postsNotRead` names someone, delegate to `signals` once more/);
  assert.match(root, /Every published person is owed that lookup, also one who already has a verified handle/);
  assert.match(root, /Do this once in a run/);
  assert.match(root, /`discoveryStillOpen` names people whose profile lookup cannot be finished in this run.*do not delegate for them/);
  assert.match(root, /Never describe a lookup that is open as made/);
  assert.match(root, /Only a published finding is cited/);
  // Both agents read the same standing, from the one place that works it out.
  const finish = text('../agent/subagents/signals/tools/finish_signals.ts');
  assert.ok(finish.includes("import { groupOnX } from '../../../../lib/x-coverage.ts';") && finish.includes('buyingGroupOnX: groupOnX(account)'));
  assert.ok(text('../lib/research.ts').includes('...(open ? { buyingGroupOnX: groupOnX(account) } : {}),'));
  // It goes by the lookup's own rule for what stands, and holds no copy of it.
  const coverage = text('../lib/x-coverage.ts');
  assert.match(coverage, /discoveryStep\(discovered\.get\(person\.key\), runId\)/);
  assert.doesNotMatch(coverage, /staleMs|attempts/);

  // The tool says the same, and takes a call with no question.
  const { xTools } = await import('../lib/x-tools.ts');
  const tool = xTools.search_x_posts;
  assert.match(tool.description, /Leave `query` out for a survey/);
  assert.match(tool.description, /it is never a sign that a person has not written about their work/);
  const takes = (input) => tool.inputSchema.safeParse({ domain: 'example.com', ...input }).success;
  assert.deepEqual([takes({}), takes({ scope: 'people' }), takes({ query: 'which coding agents the team uses' }), takes({ query: 'short' }), takes({ query: '' })], [true, true, true, false, false]);

  // Nothing here knows an account, a person, a product or a post: what to look for comes from the run.
  for (const source of [guide, root, tool.description, text('../lib/x-search.ts'), text('../lib/x-signals.ts'), coverage]) assert.doesNotMatch(source, /\bZed\b|zeddotdev|as__cii|GPUI|\bCollab\b|worktree/i);
});
