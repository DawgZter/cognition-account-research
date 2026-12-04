// The check that decides whether an X profile a lookup suggested for a buying-group person is theirs
// (lib/x-identity.ts). Nothing here reaches GitHub, the web, Deepline, the profile lookup or X: GitHub’s
// API, the pages and the lookup are stand-ins, and the Deepline CLI is the stub script. The company, its
// people, their accounts and every address are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'RESEARCH_MODEL', 'DEEPLINE_STUB_FAIL', 'THE_ORG_API_KEY', 'XAI_API_KEY', 'GITHUB_TOKEN', 'PROFILE_LOOKUP_MCP_URL', 'PROFILE_LOOKUP_MCP_TOKEN', 'RESEARCH_MAX_PROFILE_LOOKUPS', 'RESEARCH_MAX_SOURCE_READS', 'RESEARCH_MAX_GITHUB_READS'])
  delete process.env[name];
Object.assign(process.env, { ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'x-identity-test-')), 'accounts'), DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'), ORG_CHART_SOURCE: 'off' });

const { newRun, readAccount, updateAccount } = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const { attachProfileHandle, findXHandles, keepHandles, xState } = await import('../lib/x-signals.ts');
const { discoverGroupProfiles, PROFILE_MCP } = await import('../lib/x-discovery.ts');
const { corroborateXCandidate, corroborationStanding, identityLimits } = await import('../lib/x-identity.ts');

// GitHub’s API, as a stand-in: an organisation’s public members, and a user’s profile with everything
// GitHub returns for one, including what this check must never read.
const github = { members: {}, users: {}, status: 200 };
const calls = [];
const http = async (address, init = {}) => {
  const url = new URL(address);
  assert.equal(url.host, 'api.github.com', 'no other host is asked directly');
  assert.equal(init.headers.authorization, undefined);
  calls.push(url.pathname);
  if (github.status !== 200) return new Response('{}', { status: github.status });
  const [, kind, name, rest] = url.pathname.split('/');
  if (kind === 'orgs' && rest === 'public_members' && github.members[name]) return Response.json(github.members[name].map((login) => ({ login, type: login.endsWith('-bot') ? 'Bot' : 'User' })));
  if (kind === 'users' && github.users[name])
    return Response.json({ login: name, type: 'User', html_url: 'https://github.com/' + name, email: name + '.private@mail.example', location: 'Somewhere Private', bio: 'Write to ' + name + '.private@mail.example', ...github.users[name] });
  return new Response('{}', { status: 404 });
};
const web = new Map();
const reads = [];
const read = async (url) => {
  reads.push(url);
  if (!web.has(url)) throw new Error('The page returned 404.');
  return { content: web.get(url), url };
};
const deps = { read, http };

// An account with the stub’s people published to its buying group.
async function start(domain, keys) {
  assert.equal((await research.admitRun(domain, (kind) => newRun(kind, 'agent', 'test model'), 900_000)).admitted, true);
  await research.resolveAccount(domain);
  await research.findPeople(domain, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  await research.findPeople(domain, { question: 'Who are the engineers?', roles: ['Staff Software Engineer'] });
  await research.findPeople(domain, { question: 'Who runs developer productivity?', roles: ['Head of Developer Productivity'] });
  for (const key of keys) await research.publishPerson(domain, { key, relevance: 'Returned by a role search for engineering.' });
}
// The GitHub organisations the signals research holds for the account, as lib/signals.ts saves them.
const setOrgs = (domain, orgs) =>
  updateAccount(domain, (a) => {
    a.signals = { status: 'pending', runId: a.run.id, startedAt: a.run.startedAt, findings: [], tools: [], ...(a.signals ?? {}), orgs: orgs.map((org) => ({ checkedAt: a.run.startedAt, ...org })) };
  });
const NAMES = { 'ada-lovelace': 'Ada Lovelace', 'grace-hopper': 'Grace Hopper', 'barbara-liskov': 'Barbara Liskov', 'edsger-dijkstra': 'Edsger Dijkstra' };
// A candidate, as lib/x-discovery.ts hands one over: the person, the company, the suggested handle and
// the pages the lookup pointed to.
const candidate = (domain, key, handle, hints = [], name = NAMES[key]) => ({ person: { key, name, linkedinUrl: 'https://www.linkedin.com/in/' + key }, company: { domain, name: 'Example Systems' }, handle, profileUrl: 'https://x.com/' + handle, hints });
const lookups = async (domain) => (await readAccount(domain)).run.lookups;

test('a suggested handle is confirmed only by what the person’s employer-anchored GitHub profile itself states', async () => {
  const domain = 'identity.example.com';
  const check = (key, handle, hints, name) => corroborateXCandidate(candidate(domain, key, handle, hints, name), deps);
  await start(domain, ['ada-lovelace', 'grace-hopper', 'barbara-liskov', 'edsger-dijkstra']);
  github.members = { 'example-eng': ['ada-l', 'ada-bot', 'gracehopper', 'grace-h2', 'bliskov', 'edsger', 'zed-unrelated'] };
  github.users = {
    // Ada’s profile states her X account and links the LinkedIn profile the account holds for her.
    'ada-l': { name: 'Ada Lovelace', twitter_username: 'ada_codes', blog: 'https://www.linkedin.com/in/ada-lovelace' },
    'ada-bot': { name: 'Ada Lovelace', twitter_username: 'not_a_person' },
    // Two members carry Grace’s name, each with an X account of their own.
    gracehopper: { name: 'Grace Hopper', twitter_username: 'grace_one' },
    'grace-h2': { name: 'Grace Hopper', twitter_username: 'grace_two' },
    // Barbara’s profile states nothing, and Edsger’s only links his site, written without https.
    bliskov: { name: 'Barbara Liskov', twitter_username: null, blog: '' },
    edsger: { name: 'Edsger Dijkstra', twitter_username: null, blog: 'edsger.example.dev' },
    'zed-unrelated': { name: 'Zed Unrelated', twitter_username: 'zed_unrelated' },
  };
  web.set('https://edsger.example.dev/', '# Edsger Dijkstra\n\nNotes on build systems and release engineering.\n\n[Twitter](https://x.com/edsgerwd)\n');

  // With no GitHub organisation confirmed as the company’s there is no member list to check against.
  // The check could not be made, which is not a refusal of the handle, and the specialist is told what
  // would make it possible.
  await setOrgs(domain, [{ name: 'example-eng' }]);
  assert.deepEqual(await check('ada-lovelace', 'ada_codes'), { verified: false, transient: true, reason: 'No GitHub organisation is confirmed as the company’s, so there is no member list to look in.' });
  const waiting = await corroborationStanding(domain);
  assert.deepEqual([Object.keys(waiting), waiting.githubOrganisations, calls], [['githubOrganisations', 'note'], [], []]);
  assert.match(waiting.note, /^No GitHub organisation is confirmed as the company’s, so there is no member list to look in\. Until one is, only a page on the company’s own site can confirm/);
  assert.match(waiting.note, /Confirm the organisation first: read_github does when its profile lists the account’s domain/);

  // A page of the company’s site that links an account does not by that make it the company’s: a page
  // links a contributor’s profile and a dependency the same way. A record saved on a link alone is read as
  // unconfirmed unless the account carries the company’s name, and nothing is asked of it. GitHub’s own
  // profile of the organisation, listing the company’s domain, confirms it (lib/github-orgs.ts).
  await setOrgs(domain, [{ name: 'example-eng', confirmed: 'site' }]);
  assert.deepEqual([(await corroborationStanding(domain)).githubOrganisations, await check('ada-lovelace', 'ada_codes'), calls], [[], { verified: false, transient: true, reason: 'No GitHub organisation is confirmed as the company’s, so there is no member list to look in.' }, []]);
  await setOrgs(domain, [{ name: 'example-eng', confirmed: 'site' }, { name: 'example-systems', confirmed: 'site' }]);
  assert.deepEqual((await corroborationStanding(domain)).githubOrganisations, ['example-systems']);
  await setOrgs(domain, [{ name: 'example-eng', confirmed: 'profile' }]);
  assert.deepEqual((await corroborationStanding(domain)).githubOrganisations, ['example-eng']);
  // Two candidates checked at once wait for one member list. Only a member whose login looks made from
  // the person’s name is opened, a bot never is, and nobody outside the list is asked about at all.
  const [ada, grace] = await Promise.all([check('ada-lovelace', 'ada_codes'), check('grace-hopper', 'grace_one')]);
  assert.deepEqual([...calls].sort(), ['/orgs/example-eng/public_members', '/users/ada-l', '/users/grace-h2', '/users/gracehopper']);
  assert.deepEqual(ada, {
    verified: true,
    anchor: { kind: 'GitHub profile', url: 'https://github.com/ada-l', shown: 'Ada Lovelace (github.com/ada-l, a public member of github.com/example-eng) gives x.com/ada_codes as their X account, and links the LinkedIn profile the account holds.' },
  });
  // Two members by the name confirm nobody, whichever of their handles was suggested.
  assert.deepEqual(grace, { verified: false, reason: 'More than one public member of github.com/example-eng shows that name, and nothing tells them apart.' });

  // The handle has to be the one the profile states: the same in other letters is, another is not. A
  // profile already read is not asked for again.
  assert.equal((await check('ada-lovelace', 'Ada_Codes')).verified, true);
  assert.deepEqual(await check('ada-lovelace', 'another_ada'), { verified: false, reason: 'Their GitHub profile states a different X account.' });
  assert.equal(calls.length, 4);
  assert.deepEqual(await check('barbara-liskov', 'b_liskov'), { verified: false, reason: 'Their GitHub profile states no X account.' });

  // Edsger’s profile states no X account and links one site. That page carries his name and links one X
  // account, so that handle is his, and no other is.
  assert.deepEqual(await check('edsger-dijkstra', 'edsgerwd'), {
    verified: true,
    anchor: { kind: 'personal site', url: 'https://edsger.example.dev/', shown: 'The site linked from Edsger Dijkstra’s GitHub profile (github.com/edsger, a public member of github.com/example-eng) carries their name and links x.com/edsgerwd and no other X account.' },
  });
  assert.deepEqual(await check('edsger-dijkstra', 'edsger_d'), { verified: false, reason: 'Their GitHub profile states no X account, and the site it links does not tie this one to them.' });
  assert.deepEqual([calls.slice(4), reads], [['/users/bliskov', '/users/edsger'], ['https://edsger.example.dev/']]);

  // A candidate for nobody on the account, for a name that is not that person’s, or for the company’s
  // own handle, is refused before anything is asked.
  assert.deepEqual(await check('nobody', 'ada_codes', [], 'Ada Lovelace'), { verified: false, reason: 'The candidate is not for a published person of this account.' });
  assert.deepEqual(await check('ada-lovelace', 'grace_one', [], 'Grace Hopper'), { verified: false, reason: 'The candidate is not for a published person of this account.' });
  assert.deepEqual(await check('ada-lovelace', 'ExampleSystems'), { verified: false, reason: 'The handle is the company’s own, which is not a person’s.' });
  assert.equal(calls.length, 6);

  // The check writes nothing to the record but what it spent: no handle, no account, nothing personal.
  const account = await readAccount(domain);
  assert.deepEqual([xState(account).handles, account.run.lookups.xIdentityReads, account.run.lookups.githubReads, account.run.lookups.xIdentityPages, account.run.lookups.sourceReads], [[], 6, 6, 1, 1]);
  const kept = JSON.stringify(account);
  for (const never of ['mail.example', 'Somewhere Private', 'ada_codes', 'ada-l"', 'grace_one', 'grace_two', 'gracehopper', 'grace-h2', 'bliskov', 'edsgerwd', 'zed-unrelated', 'not_a_person']) assert.equal(kept.includes(never), false, never + ' was kept');
});

test('what the account already holds and what the company’s own pages show come first, and a page elsewhere is never read', async () => {
  const domain = 'strict.example.com';
  const check = (key, handle, hints, more = {}) => corroborateXCandidate(candidate(domain, key, handle, hints), { ...deps, ...more });
  calls.length = reads.length = 0;
  await start(domain, ['ada-lovelace', 'grace-hopper', 'barbara-liskov', 'edsger-dijkstra']);
  await setOrgs(domain, [{ name: 'example-eng', confirmed: 'profile' }]);
  github.members = { 'example-eng': ['ada-lovelace-dev', 'bliskov'] };
  github.users = {
    'ada-lovelace-dev': { name: 'Ada Lovelace', twitter_username: 'another_ada', blog: 'linkedin.com/in/ada-lovelace-99' },
    bliskov: { name: 'Barbara Liskov', twitter_username: 'b_liskov', blog: '' },
  };
  const team = `https://${domain}/team`;
  web.set(team, '# Team\n\n### Barbara Liskov\n\nStaff Software Engineer\n\n[X](https://x.com/qq__zz)\n\n### Edsger Dijkstra\n\n[X](https://x.com/edsgerwd)\n\n## Offices\n\nLondon\n');

  // A handle a provider’s profile states for this person is a candidate, and it settles nothing. That a
  // lookup suggests the same one is two indexes agreeing, which is not a page: the check goes on to what
  // this server can read for itself, as for any candidate, and here that confirms nothing. A provider’s
  // profile that gives the handle to somebody else leaves it nobody’s.
  assert.equal((await attachProfileHandle(domain, { person: 'grace-hopper', handle: 'shared_one', provider: 'Crustdata, through Deepline', profileUrl: 'https://www.linkedin.com/in/grace-hopper' })).attached, true);
  assert.deepEqual(await check('grace-hopper', 'Shared_One'), { verified: false, reason: 'No public member of github.com/example-eng shows that name on their GitHub profile.' });
  assert.deepEqual(await check('ada-lovelace', 'shared_one'), { verified: false, reason: 'A provider’s profile gives this handle to somebody else on this account, and nothing independent says whose it is.' });
  assert.deepEqual([calls, reads], [['/orgs/example-eng/public_members'], []]);
  // A handle already verified for this person, on a page this server read, is theirs on that evidence.
  // Verified for somebody else, it is refused. Neither asks anything.
  const held = { kind: 'GitHub profile', url: 'https://github.com/edsger', shown: 'Edsger Dijkstra gives x.com/held_one as their X account.' };
  await updateAccount(domain, (a) => void keepHandles(a, [{ handle: 'held_one', owner: 'person', person: 'Edsger Dijkstra', evidence: { kind: 'anchor', url: held.url, anchor: held.kind, shown: held.shown, person: 'edsger-dijkstra' } }]));
  assert.deepEqual(await check('edsger-dijkstra', 'Held_One'), { verified: true, anchor: held });
  assert.deepEqual(await check('ada-lovelace', 'held_one'), { verified: false, reason: 'The handle is already verified on this account as somebody else’s.' });
  assert.deepEqual([calls, reads], [['/orgs/example-eng/public_members'], []]);

  // The lookup pointed to two pages. The one on the company’s own site is read by this server and held
  // to the rules a team page is held to: the link sits under her name, so the handle is hers. The page
  // on somebody else’s site is the lookup’s own word, and is never read.
  assert.deepEqual(await check('barbara-liskov', 'qq__zz', ['https://elsewhere.example.org/barbara', team]), { verified: true, anchor: { kind: 'company page', url: team, shown: 'Barbara Liskov … X → x.com/qq__zz' } });
  // The same page puts another handle under Edsger’s name, so it is not Ada’s. The page is not read twice.
  assert.deepEqual(await check('ada-lovelace', 'edsgerwd', [team]), { verified: false, reason: 'A page on the company’s own site puts this handle under another name.' });
  assert.deepEqual([calls, reads], [['/orgs/example-eng/public_members'], [team]]);

  // The profile by Ada’s name links another LinkedIn profile than the one the account holds, so it is a
  // namesake’s, whatever X account it states.
  assert.deepEqual(await check('ada-lovelace', 'another_ada', ['https://elsewhere.example.org/ada']), { verified: false, reason: 'The GitHub profile by that name links a different LinkedIn profile from the one the account holds.' });
  assert.deepEqual([calls, reads], [['/orgs/example-eng/public_members', '/users/ada-lovelace-dev'], [team]]);
  // Barbara’s states the handle outright. Once the roster holds two people called Barbara Liskov, a
  // profile that shows her name and nothing more is not known to be hers.
  assert.deepEqual(await check('barbara-liskov', 'b_liskov'), { verified: true, anchor: { kind: 'GitHub profile', url: 'https://github.com/bliskov', shown: 'Barbara Liskov (github.com/bliskov, a public member of github.com/example-eng) gives x.com/b_liskov as their X account.' } });
  await updateAccount(domain, (a) => {
    for (const id of ['row-1', 'row-2']) a.orgChart.rows.push({ id, name: 'Barbara Liskov', firstName: 'Barbara', lastName: 'Liskov', title: 'Engineer', department: 'Engineering' });
  });
  const namesake = { verified: false, reason: 'The account holds more than one person named Barbara Liskov, and the GitHub profile by that name shows nothing that tells them apart.' };
  assert.deepEqual([await check('barbara-liskov', 'b_liskov'), calls.length], [namesake, 3]);

  // A refresh is a new run, and what was read is read again. When the run’s GitHub allowance ends
  // before a profile is opened, the check did not finish: that is not a refusal, and it can be made again.
  await research.settleRun(domain, 'completed');
  assert.equal((await research.admitRun(domain, (kind) => newRun(kind, 'agent', 'test model'), 900_000)).run.kind, 'refresh');
  await setOrgs(domain, [{ name: 'example-eng', confirmed: 'profile' }]);
  calls.length = 0;
  assert.deepEqual(await check('barbara-liskov', 'b_liskov', [], { env: { RESEARCH_MAX_GITHUB_READS: '1' } }), { verified: false, transient: true, reason: 'This run allows 1 GitHub request and has used them.' });
  assert.deepEqual(calls, ['/orgs/example-eng/public_members']);
  assert.deepEqual([await check('barbara-liskov', 'b_liskov'), calls], [namesake, ['/orgs/example-eng/public_members', '/users/bliskov']]);
  assert.deepEqual([(await lookups(domain)).xIdentityReads, (await lookups(domain)).githubReads, (await lookups(domain)).xIdentityPages], [2, 2, undefined]);
  for (const never of ['another_ada', 'b_liskov', 'qq__zz', 'mail.example']) assert.equal(JSON.stringify(await readAccount(domain)).includes(never), false, never + ' was kept');
});

test('a check that could not be made says nothing about the handle, and is made again when it can be', async () => {
  const domain = 'down.example.com';
  const check = () => corroborateXCandidate(candidate(domain, 'ada-lovelace', 'ada_codes'), deps);
  calls.length = 0;
  await start(domain, ['ada-lovelace']);
  await setOrgs(domain, [{ name: 'example-eng', confirmed: 'profile' }]);
  github.members = { 'example-eng': ['ada-l'] };
  github.users = { 'ada-l': { name: 'Ada Lovelace', twitter_username: 'ada_codes', blog: '' } };
  github.status = 500;
  try {
    assert.deepEqual(await check(), { verified: false, transient: true, reason: 'GitHub returned 500.' });
  } finally {
    github.status = 200;
  }
  // The list that failed was not kept as an answer, so it is asked for again.
  assert.deepEqual(await check(), { verified: true, anchor: { kind: 'GitHub profile', url: 'https://github.com/ada-l', shown: 'Ada Lovelace (github.com/ada-l, a public member of github.com/example-eng) gives x.com/ada_codes as their X account.' } });
  assert.deepEqual(calls, ['/orgs/example-eng/public_members', '/orgs/example-eng/public_members', '/users/ada-l']);
  // Outside an open run nothing is asked.
  await research.settleRun(domain, 'completed');
  assert.deepEqual([await check(), calls.length], [{ verified: false, transient: true, reason: 'No research run is open for this account.' }, 3]);
});

// ---------------------------------------------------------------- Wired to the lookup
// The profile lookup, as a stand-in that speaks its protocol and answers the way the server does: two
// pieces of text, a summary in prose and then the result as JSON. It suggests one account for each
// person it holds a record for, and answers no_match for anybody else.
const TOKEN = ['lookup', 'value', 'for', 'this', 'test'].join('-');
const ENV = { PROFILE_LOOKUP_MCP_URL: PROFILE_MCP.url, PROFILE_LOOKUP_MCP_TOKEN: TOKEN };
const suggested = { 'Ada Lovelace': 'ada_builds', 'Grace Hopper': 'grace_other', 'Barbara Liskov': 'b_liskov', 'Edsger Dijkstra': 'edsger_d' };
const asked = [];
const lookup = async (address, init) => {
  const body = JSON.parse(init.body);
  if (body.method === 'initialize') return Response.json({ jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} } } }, { headers: { 'mcp-session-id': 'session-1' } });
  if (body.method === 'notifications/initialized') return new Response(null, { status: 202 });
  assert.equal(body.params.name, PROFILE_MCP.tool, 'the lookup is asked for its one tool');
  const name = body.params.arguments.expected_name;
  asked.push(name);
  const handle = suggested[name];
  const summary = handle ? `Found one X profile for ${name}: @${handle}. Treat it as a candidate until it is corroborated.` : `No X profile was found for ${name}.`;
  const answer = handle
    ? { status: 'found', candidates: [{ handle, url: 'https://x.com/' + handle, sourceFields: ['twitter_url'] }], flags: [], reason: 'One X profile is stated on the indexed record.', retryable: false }
    : { status: 'no_match', candidates: [], flags: [], reason: 'no_x_profile_in_record', retryable: false };
  return Response.json({ jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: summary }, { type: 'text', text: JSON.stringify(answer) }] } });
};
const routed = (address, init) => (String(address) === PROFILE_MCP.url ? lookup(address, init) : http(address, init));
const bought = [];
const emails = async (action) => {
  bought.push(action);
  return { profile: { personal_email: [] } };
};

test('wired into the lookup, every published person is covered, and a suggested profile becomes a handle only when the check confirms it', async () => {
  const domain = 'wired.example.com';
  calls.length = reads.length = 0;
  // Five published people, each with a LinkedIn address on the account. Alan is added as the fifth.
  await start(domain, ['ada-lovelace', 'grace-hopper', 'barbara-liskov', 'edsger-dijkstra']);
  await updateAccount(domain, (a) => {
    a.people['alan-turing'] = { ...a.people['edsger-dijkstra'], key: 'alan-turing', name: 'Alan Turing', firstName: 'Alan', lastName: 'Turing', title: 'Director of Platform', linkedinUrl: 'https://www.linkedin.com/in/alan-turing' };
  });
  // The company’s GitHub organisation lists four of them. Only Barbara’s profile states an X account.
  github.members = { 'example-eng': ['ada-l', 'gracehopper', 'bliskov', 'edsger'] };
  github.users = {
    'ada-l': { name: 'Ada Lovelace', twitter_username: 'ada_builds', blog: '' },
    gracehopper: { name: 'Grace Hopper', twitter_username: null, blog: '' },
    bliskov: { name: 'Barbara Liskov', twitter_username: 'b_liskov', blog: 'https://www.linkedin.com/in/barbara-liskov' },
    edsger: { name: 'Edsger Dijkstra', twitter_username: null, blog: '' },
  };

  // What comes before the lookup, through find_x_handles: the company’s team page ties Ada’s handle to
  // her, the provider’s profile of Grace states one, and its profiles of the other three state none.
  // Only the page verifies. What the provider’s profile states is Grace’s candidate, and is not shown.
  const team = `https://${domain}/team`;
  web.set(team, '# Team\n\n### Ada Lovelace\n\nChief Technology Officer\n\n[X](https://x.com/ada_builds)\n\n## Offices\n\nLondon\n');
  const profile = (name, key, slug) => ({ basic_profile: { name }, social_handles: { professional_network_identifier: { profile_url: 'https://www.linkedin.com/in/' + key }, twitter_identifier: { slug } } });
  const profiles = async () => ({ profiles: [profile('Grace Hopper', 'grace-hopper', 'gracehopper'), profile('Barbara Liskov', 'barbara-liskov', ''), profile('Edsger Dijkstra', 'edsger-dijkstra', ''), profile('Alan Turing', 'alan-turing', '')] });
  const known = await findXHandles(domain, team, { read, http, profiles });
  assert.deepEqual([known.verified.map((entry) => [entry.handle, entry.key]), known.candidates.map((entry) => entry.key)], [[['ada_builds', 'ada-lovelace']], ['grace-hopper']]);
  assert.deepEqual(known.profiles.looked.map((entry) => [entry.key, entry.candidate]), [['grace-hopper', true], ['barbara-liskov', undefined], ['edsger-dijkstra', undefined], ['alan-turing', undefined]]);
  assert.equal(JSON.stringify(known).includes('gracehopper'), false);

  // What the tool does: the check is handed in, and what it has to rest on is added to the answer.
  const source = readFileSync(fileURLToPath(new URL('../agent/subagents/signals/tools/discover_x_profiles.ts', import.meta.url)), 'utf8');
  assert.ok(source.includes('execute: ({ domain, retry }, ctx) => discoverGroupProfiles(domain, { retry }, { ...signalDeps(ctx), corroborate: corroborateXCandidate }).then(async (result) => ({ ...result, corroboration: await corroborationStanding(domain) })),'));
  const tool = (input = {}) => discoverGroupProfiles(domain, input, { read, http: routed, emails, env: ENV, sleep: async () => {}, corroborate: corroborateXCandidate }).then(async (result) => ({ ...result, corroboration: await corroborationStanding(domain) }));
  const standing = (result) => result.people.map((person) => [person.key, person.outcome, person.handle]);
  const times = (name) => asked.filter((entry) => entry === name).length;

  // Everybody is looked up once. Ada already had a verified handle and keeps it: the lookup suggests the
  // same one. Grace holds only a provider’s candidate, which is no handle and no check on the lookup, so
  // she is treated like Barbara and Edsger: the lookup suggests a profile, and with no organisation
  // confirmed yet the check cannot be made, so no profile is anybody’s handle, GitHub is not asked, and
  // the answer says what would make the check possible. Alan has no record.
  const early = await tool();
  assert.deepEqual(standing(early), [
    ['ada-lovelace', 'confirmed_existing', 'ada_builds'],
    ['grace-hopper', 'awaiting_corroboration', undefined],
    ['barbara-liskov', 'awaiting_corroboration', undefined],
    ['edsger-dijkstra', 'awaiting_corroboration', undefined],
    ['alan-turing', 'no_match', undefined],
  ]);
  assert.deepEqual([xState(await readAccount(domain)).handles.map((entry) => entry.handle), calls, reads, early.corroboration.githubOrganisations], [['ada_builds', 'gracehopper'], [], [team], []]);
  assert.match(early.corroboration.note, /Confirm the organisation first: read_github does when its profile lists the account’s domain/);
  assert.equal((JSON.stringify(early) + JSON.stringify(await readAccount(domain))).includes('b_liskov'), false);

  // With the organisation confirmed, the two who were left open are taken up again by name.
  await setOrgs(domain, [{ name: 'example-eng', confirmed: 'profile' }]);
  const result = await tool({ retry: ['barbara-liskov', 'edsger-dijkstra'] });
  assert.deepEqual([result.asked, result.corroboration.githubOrganisations], [['barbara-liskov', 'edsger-dijkstra'], ['example-eng']]);
  // Barbara’s suggested handle is the one her employer-anchored GitHub profile states, so it is hers,
  // and the page that says so is saved as its evidence. Edsger’s is stated nowhere this server can
  // read, so it is used for nothing, whatever the lookup said.
  assert.deepEqual(standing(result), [
    ['ada-lovelace', 'confirmed_existing', 'ada_builds'],
    ['grace-hopper', 'awaiting_corroboration', undefined],
    ['barbara-liskov', 'verified', 'b_liskov'],
    ['edsger-dijkstra', 'candidate_unconfirmed', undefined],
    ['alan-turing', 'no_match', undefined],
  ]);
  const account = await readAccount(domain);
  assert.deepEqual(xState(account).handles.map((entry) => [entry.handle, entry.person, entry.evidence.kind]), [['ada_builds', 'Ada Lovelace', 'page'], ['gracehopper', 'Grace Hopper', 'profile'], ['b_liskov', 'Barbara Liskov', 'anchor']]);
  assert.deepEqual(xState(account).handles.at(-1).evidence, {
    kind: 'anchor',
    url: 'https://github.com/bliskov',
    anchor: 'GitHub profile',
    shown: 'Barbara Liskov (github.com/bliskov, a public member of github.com/example-eng) gives x.com/b_liskov as their X account, and links the LinkedIn profile the account holds.',
    person: 'barbara-liskov',
  });
  // Only the two people the check was asked about were looked for on GitHub: Ada’s profile was never
  // opened, nor Grace’s, who was not named, and no page was read beyond the team page.
  assert.deepEqual([[...calls].sort(), reads], [['/orgs/example-eng/public_members', '/users/bliskov', '/users/edsger'], [team]]);

  // Nobody is left that a call takes by itself, so a further call asks the lookup nothing.
  const again = await tool();
  assert.deepEqual([again.status, ['Ada Lovelace', 'Grace Hopper', 'Barbara Liskov', 'Edsger Dijkstra', 'Alan Turing'].map(times)], ['nothing_to_do', [1, 1, 2, 2, 1]]);
  // What the lookup suggested and was not confirmed, and what it said in its own words, is nowhere on
  // the record or in any answer.
  const shown = JSON.stringify(await readAccount(domain)) + JSON.stringify([early, result, again]);
  for (const never of ['grace_other', 'edsger_d', 'Treat it as a candidate', 'stated on the indexed record', 'mail.example', TOKEN]) assert.equal(shown.includes(never), false, never + ' was kept');
});

test('the check reads four fields of a GitHub profile and an X account’s own word from two fixed hosts, asks no provider and no search, and writes only what it spent', () => {
  const library = readFileSync(fileURLToPath(new URL('../lib/x-identity.ts', import.meta.url)), 'utf8');
  assert.deepEqual([...new Set([...library.matchAll(/\buser\.(\w+)/g)].map((match) => match[1]))].sort(), ['blog', 'login', 'name', 'twitter_username', 'type']);
  // GitHub’s API, and X’s own embed service for the one account whose bio is compared. Nothing else.
  assert.deepEqual([...new Set(library.match(/https:\/\/[a-z.]+/g))].sort(), ['https://api.github.com', 'https://github.com', 'https://syndication.twitter.com']);
  // Of an X account only its own entry is read: the handle it is under, its bio, and the addresses its
  // profile links.
  const embed = library.slice(library.indexOf('export function embeddedProfile'), library.indexOf('const viaXEmbed'));
  assert.deepEqual([...new Set([...embed.matchAll(/\bentry\.(\w+)/g)].map((match) => match[1]))].sort(), ['description', 'entities', 'screen_name']);
  assert.doesNotMatch(embed, /location|email|followers|profile_image/);
  // The organisation’s own member list and a member’s profile are the only things asked of GitHub.
  assert.deepEqual([...library.matchAll(/github\(account, ([^,]+),/g)].map((match) => match[1]), ['`/orgs/${org}/public_members?per_page=${identityLimits.members}`', "'/users/' + candidate.login"]);
  assert.doesNotMatch(library, /runPlay|deepline|\/search\/|email_to_profile|PROFILE_LOOKUP|mcp|keepHandles|attachProfileHandle|startStep/i);
  // One change to the record, which takes a request or a page read from the run’s allowance.
  assert.equal(library.match(/updateAccount\(/g).length, 1);
  assert.deepEqual([identityLimits.orgs, identityLimits.loginsPerPerson, identityLimits.pagesPerCandidate, identityLimits.githubRequests, identityLimits.pageReads], [2, 3, 3, 20, 6]);
});
