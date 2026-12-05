// Whose an X handle is, and whose words a post on it may be read as (lib/x-authorship.ts, with the public
// check of candidates in lib/x-candidates.ts and lib/x-identity.ts). Nothing here reaches GitHub, X, the
// web or any provider: GitHub's API and X's embed service are one stand-in, pages are a map of text, and
// the second copy of a team page is a function.
//
// One account below is a fixture drawn from public facts about a real company, as they were given for
// this work: zed.dev/team links two people's X accounts under their names, and links Ben Brandt to
// github.com/benbrandt, whose GitHub profile gives benjaminbrandt.com. The X account @benjaminbrandt says
// “Rust Engineer at Zed” in its bio and links that same site. The X account @chrisbiscardi links
// christopherbiscardi.com and rustadventure.dev, and that personal site names Chris Biscardi and links
// Rust Adventure and a GitHub account. Everything else in the fixture is a stand-in: the page text, the
// other X accounts tried against Ben Brandt, the findings, and that a provider's profile was what first
// stated the two handles. Every other account, person and address in this file is invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'RESEARCH_MODEL', 'DEEPLINE_STUB_FAIL', 'THE_ORG_API_KEY', 'XAI_API_KEY', 'GITHUB_TOKEN', 'PROFILE_LOOKUP_MCP_URL', 'PROFILE_LOOKUP_MCP_TOKEN', 'RESEARCH_MAX_PROFILE_LOOKUPS', 'RESEARCH_MAX_SOURCE_READS', 'RESEARCH_MAX_GITHUB_READS'])
  delete process.env[name];
Object.assign(process.env, { ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'x-authorship-test-')), 'accounts'), DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'), ORG_CHART_SOURCE: 'off' });

const { emptyAccount, newRun, readAccount, updateAccount } = await import('../lib/store.ts');
const rule = await import('../lib/x-authorship.ts');
const signals = await import('../lib/signals.ts');
const { attachProfileHandle, candidateHandles, keepHandles, listXHandles, verifiedHandles, verifyPageHandles, withdrawLookup, xState } = await import('../lib/x-signals.ts');
const { candidateLabel, candidateLimits, checkCandidates } = await import('../lib/x-candidates.ts');
const { corroborateXCandidate, embeddedProfile } = await import('../lib/x-identity.ts');
const { groupOnX } = await import('../lib/x-coverage.ts');
const { xTools } = await import('../lib/x-tools.ts');

const text = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const PROVIDER = 'Crustdata, through Deepline';
// The answer of a profile lookup that ties a handle to a person, as it is saved with the handle
// (lib/x-discovery.ts), and the address one invented person was asked about by.
const TIE = { status: 'found', candidates: 1, anchor: 'linkedin_url', linkedin: 'match', name: 'full', flags: [] };
const LINKEDIN_ADA = 'https://www.linkedin.com/in/ada-lovelace';

// ---------------------------------------------------------------- Stand-ins
// GitHub's API and X's embed service. A GitHub user comes back with everything GitHub returns for one,
// including what the check must never read, and an X account as the timeline page X serves for it: the
// account's own entry, with its bio and the addresses its profile links, inside the page's data.
const github = { members: {}, users: {} };
const xAccounts = {};
const asked = [];
const embed = ({ handle, name, bio, links = [], reposted }) => {
  const owner = { screen_name: handle, name, description: bio, location: 'Somewhere Private', entities: { description: { urls: [] }, url: { urls: links.map((link) => ({ display_url: link.replace('https://', ''), expanded_url: link, url: 'https://t.co/short' })) } } };
  const data = { props: { pageProps: { timeline: { entries: [{ type: 'tweet', content: { tweet: { text: 'A post.', user: owner, ...(reposted ? { retweeted_status: { text: 'Somebody else’s post.', user: reposted } } : {}) } } }] } } } };
  return `<!DOCTYPE html><html><body><div id="__next"></div><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></body></html>`;
};
const http = async (address) => {
  const url = new URL(address);
  asked.push(url.host + url.pathname);
  if (url.host === 'api.github.com') {
    const [, kind, name, rest] = url.pathname.split('/');
    if (kind === 'orgs' && rest === 'public_members' && github.members[name]) return Response.json(github.members[name].map((login) => ({ login, type: 'User' })));
    if (kind === 'users' && github.users[name.toLowerCase()]) return Response.json({ login: name, type: 'User', email: name + '.private@mail.example', location: 'Somewhere Private', bio: 'A GitHub bio, which is never read.', ...github.users[name.toLowerCase()] });
    return new Response('{}', { status: 404 });
  }
  assert.equal(url.host, 'syndication.twitter.com', 'no other host is asked directly');
  const account = xAccounts[decodeURIComponent(url.pathname.split('/').at(-1)).toLowerCase()];
  return account ? new Response(embed(account), { headers: { 'content-type': 'text/html' } }) : new Response('', { status: 404 });
};
const web = new Map();
const reads = [];
const read = async (url) => {
  reads.push(url);
  if (!web.has(url)) throw new Error('The page returned 404.');
  return { content: web.get(url), url };
};
const pageCopies = new Map();
const copies = [];
const copy = async (url) => {
  copies.push(url);
  return { markdown: pageCopies.get(url) ?? '', url };
};
const xAsked = () => asked.filter((entry) => entry.startsWith('syndication.twitter.com/')).map((entry) => entry.split('/').at(-1));

// ---------------------------------------------------------------- Accounts
const AT = '2026-12-01T09:00:00.000Z';
const person = (key, name, title) => ({ key, name, firstName: name.split(' ')[0], lastName: name.split(' ').slice(1).join(' '), title, linkedinUrl: 'https://www.linkedin.com/in/' + key, source: 'test', foundBy: [], evidence: { role: [], company: [], identity: [] }, observedAt: AT, publishedAt: AT, email: { status: 'pending' }, phone: { status: 'pending' } });
// An account in an open run, with these people published to its buying group.
const seed = (domain, name, people, more = () => {}) =>
  updateAccount(
    domain,
    (account) => {
      account.run.status = 'running';
      account.identity = { ...account.identity, status: 'resolved', name };
      account.people = Object.fromEntries(people.map((entry) => [entry.key, entry]));
      more(account);
    },
    () => emptyAccount(domain, newRun('first', 'agent', 'test model')),
  );
const candidateFor = (domain, company, key, name, handle) => ({ person: { key, name, linkedinUrl: 'https://www.linkedin.com/in/' + key }, company: { domain, name: company }, handle, profileUrl: 'https://x.com/' + handle, hints: [] });

test('the rule is one file, kept word for word where the agent and the page each read it', () => {
  const [agent, page] = [text('../lib/x-authorship.ts'), text('../../web/lib/x-authorship.ts')];
  assert.equal(page, agent, 'apps/web/lib/x-authorship.ts and apps/agent/lib/x-authorship.ts have to be the same file. Make the change in both.');
  assert.doesNotMatch(agent, /^import /m);
  // The agent reads saved signals through it, the page reads the same record through it, and so does
  // everything a draft is written from.
  assert.match(text('../lib/signals.ts'), /import \{[^}]*\breadableSignals\b[^}]*\} from '\.\/x-authorship\.ts';/);
  assert.match(text('../../web/lib/live-model.ts'), /import \{[^}]*\breadableSignals\b[^}]*\} from '\.\/x-authorship\.ts';/);
  // A draft is written by Prose from a brief the server makes, and a rep's own edit is held to what its
  // version cites, so the drafting code reads findings and tools in more than one place. Each reader is
  // named here with the way it reads: through `standingSignals`, the record as anybody may read it, or
  // through one of the two helpers that do nothing else. A reader added without being named here fails
  // the count.
  const outreach = text('../lib/outreach.ts');
  const part = (from, to) => {
    const start = outreach.indexOf(from);
    const end = outreach.indexOf(to, start + from.length);
    assert.ok(start >= 0 && end > start, from);
    return outreach.slice(start, end);
  };
  // The helpers: the findings a rep's own edit is checked against, and the tools a brief to one person holds.
  assert.match(outreach, /const readableFindings = \(account: Account \| null\) => \(account \? standingSignals\(account\) : undefined\)\?\.findings \?\? \[\];/);
  assert.match(part('function toolsFor(', '\n}\n'), /return \[\.\.\.\(standingSignals\(account\)\?\.tools \?\? \[\]\)\]\.filter\(theirs\)/);
  // What the specialist is handed to work from, and what Prose is sent.
  assert.match(part('export async function outreachBrief(', '// ---------------------------------------------------------------- Writing a draft'), /const signals = standingSignals\(account\);/);
  const writing = part('export async function writeDraft(', '// ---------------------------------------------------------------- Feedback');
  assert.match(writing, /const signals = standingSignals\(account\);\n  const held = signals\?\.findings \?\? \[\];/);
  assert.match(writing, /const tools = toolsFor\(account, person, nowMs\);/);
  // What Prose wrote is the copy as written: no review is handed findings or tools as evidence, and
  // nothing holds a text of Prose's to them, so neither reader exists.
  assert.doesNotMatch(outreach, /function evidenceOf\(|export async function reviewDraft\(/);
  // A rep's own edit is the one text still held to the record: to the findings its version cites and
  // the tools its recommendation names, each through its helper and no other way.
  const editing = part('export async function saveRevision(', '// ---------------------------------------------------------------- Feedback');
  assert.match(editing, /const cites = readableFindings\(account\)\.filter\(\(finding\) => base\.findings\.includes\(finding\.id\)\);/);
  assert.match(editing, /for \(const tool of toolsFor\(account, person, nowMs\)\)/);
  assert.doesNotMatch(editing, /standingSignals\(|withheldSignals/);
  // Four calls in all: the two helpers, the specialist's brief and the write. Nothing in the file reads
  // the saved signals any other way, so nothing withheld can reach a brief, a text or a rep's edit.
  assert.equal(outreach.match(/standingSignals\(/g).length, 4);
  assert.doesNotMatch(outreach, /account\.signals\?\.(?:findings|tools)|\)\?\.signals\?\.findings/);
  assert.doesNotMatch(outreach, /\.signals\b/);
});

test('a handle stands only on what this server read for itself, and a post is read by the standing of the handle it is on', () => {
  const page = { handle: 'pagehandle', owner: 'person', person: 'Ada Lovelace', evidence: { kind: 'page', url: 'https://example.com/team', tie: 'card', shown: 'Ada Lovelace → x.com/pagehandle' } };
  const anchored = (anchor) => ({ handle: 'anchored', owner: 'person', person: 'Ada Lovelace', evidence: { kind: 'anchor', url: 'https://github.com/ada', anchor, shown: 'Shown.', person: 'ada' } });
  const provider = { handle: 'vendor', owner: 'person', person: 'Grace Hopper', evidence: { kind: 'profile', provider: PROVIDER, person: 'grace' } };
  // A lookup that answered with one handle from a record it matched to the LinkedIn address and the full
  // name the account holds for the person, with no caution, is the server's own tie. It is saved with
  // what the tie was, and stands while that agrees with the account (the next test holds every part).
  const people = { ada: { name: 'Ada Lovelace', linkedinUrl: LINKEDIN_ADA }, grace: { name: 'Grace Hopper', linkedinUrl: 'https://www.linkedin.com/in/grace-hopper' } };
  const looked = { handle: 'lookedup', owner: 'person', person: 'Ada Lovelace', evidence: { kind: 'lookup', person: 'ada', linkedinUrl: LINKEDIN_ADA, name: 'Ada Lovelace', handle: 'lookedup', match: TIE } };
  // A provider's profile is never evidence, and neither is one handed back as if it were a page.
  const kinds = [page, looked, anchored('GitHub profile'), anchored('personal site'), anchored('professional bio'), anchored('company page'), provider, anchored('provider profile'), { handle: 'bare' }, undefined];
  assert.deepEqual(kinds.map((record) => rule.independent(record, people)), [true, true, true, true, true, true, false, false, false, false]);
  assert.deepEqual(kinds.map((record) => rule.standingOf(record, people)), ['page', 'lookup', 'page', 'page', 'page', 'page', 'candidate', 'candidate', 'candidate', 'candidate']);
  // A page stands whoever is on the account. A lookup's tie is to a person, and stands for nobody without them.
  assert.deepEqual([rule.independent(page, undefined), rule.independent(looked, undefined), rule.independent(looked, {})], [true, false, false]);

  const handles = [page, provider, looked];
  const post = (canonical, relation, author) => ({ canonical, publisher: 'X', relation, author });
  const read = (source) => rule.unconfirmedPost(source, handles, people);
  assert.deepEqual(
    [
      // Her own words on the handle a provider's profile states for her: not confirmed.
      read(post('x.com/vendor/status/190', 'employee_statement', { name: 'Grace Hopper', key: 'grace' })),
      read(post('x.com/Vendor/status/190', 'employee_statement', { name: 'Grace Hopper', key: 'grace' })),
      // The same post already saved as a third party's attributes nothing to her.
      read(post('x.com/vendor/status/190', 'press', { name: '@vendor' })),
      // A post on a handle a lookup tied to her by her LinkedIn address is hers, and so is one on a page.
      read(post('x.com/lookedup/status/192', 'employee_statement', { name: 'Ada Lovelace', key: 'ada' })),
      // A post on a handle a page verifies is hers.
      read(post('x.com/pagehandle/status/191', 'employee_statement', { name: 'Ada Lovelace', key: 'ada' })),
      // An address that names no account is judged by its author: every handle held for Grace is a
      // candidate, and one held for Ada stands.
      read(post('x.com/i/status/190', 'employee_statement', { name: 'Grace Hopper', key: 'grace' })),
      read(post('x.com/i/status/191', 'employee_statement', { name: 'Ada Lovelace', key: 'ada' })),
      // A handle the account does not hold at all is not this rule's to judge, and nothing off X is.
      read(post('x.com/stranger/status/192', 'employee_statement', { name: 'Somebody' })),
      read({ canonical: 'example.com/engineering/java-8', publisher: 'example.com', relation: 'company_engineering' }),
    ],
    [true, true, false, false, false, true, false, false, false],
  );
  assert.deepEqual([rule.holderKey(provider, people), rule.holderKey(page, people), rule.holderKey({ ...page, person: 'Nobody Known' }, people), rule.holderKey({ handle: 'co', owner: 'account' }, people)], ['grace', 'ada', undefined, undefined]);
  // With no candidate held, nothing is withheld and the record is handed back as it is.
  const saved = { findings: [{ id: 'a', sources: [post('x.com/pagehandle/status/191', 'employee_statement', { name: 'Ada Lovelace', key: 'ada' })] }], tools: [] };
  assert.equal(rule.readableSignals(saved, [page], people), saved);
  assert.equal(rule.readableSignals(saved, undefined, undefined), saved);
  assert.equal(rule.readableSignals(undefined, handles, people), undefined);
});

test('a handle held on a lookup stands only while every part of its tie is on the record and agrees with the account: one that only says “lookup” is a candidate, to the agent and the page alike', () => {
  const people = { ada: { name: 'Ada Lovelace', linkedinUrl: LINKEDIN_ADA }, grace: { name: 'Grace Hopper', linkedinUrl: 'https://www.linkedin.com/in/grace-hopper' } };
  const sound = { handle: 'lookedup', owner: 'person', person: 'Ada Lovelace', evidence: { kind: 'lookup', person: 'ada', linkedinUrl: LINKEDIN_ADA, name: 'Ada Lovelace', handle: 'lookedup', match: TIE } };
  const saying = (change) => ({ ...sound, evidence: { ...sound.evidence, ...change } });
  const matched = (change) => saying({ match: { ...TIE, ...change } });
  const without = (part) => ({ ...sound, evidence: Object.fromEntries(Object.entries(sound.evidence).filter(([name]) => name !== part)) });
  const stands = (record, among = people) => rule.independent(record, among);

  // The tie as the lookup's round saves it stands. The same address written another way is the same
  // address, and a name is the same name whatever its case and spacing.
  assert.deepEqual([stands(sound), rule.tiedByLookup(sound, people), stands(saying({ linkedinUrl: 'http://linkedin.com/in/Ada-Lovelace/?trk=x' })), stands(saying({ name: 'ada  LOVELACE' }))], [true, true, true, true]);
  assert.deepEqual(rule.LOOKUP_MATCH, { status: 'found', candidates: 1, anchor: 'linkedin_url', linkedin: 'match', name: 'full' });
  assert.deepEqual(
    ['https://www.linkedin.com/in/Ada-Lovelace/', 'linkedin.com/in/ada-lovelace?trk=x', 'https://uk.linkedin.com/in/ada%2Dlovelace', 'https://example.com/?next=linkedin.com/in/ada-lovelace', 'https://notlinkedin.com/in/ada-lovelace', 'https://www.linkedin.com/company/ada-lovelace', 'https://www.linkedin.com/in/ada-lovelace/details/', '', undefined].map(rule.linkedinProfile),
    ['ada-lovelace', 'ada-lovelace', 'ada-lovelace', undefined, undefined, undefined, undefined, undefined, undefined],
  );

  // Everything short of it is a candidate. First what a record can lack: all that an earlier build
  // saved, the bare word, and each part by itself.
  const short = {
    'as it was first saved, with the address alone': { ...sound, evidence: { kind: 'lookup', person: 'ada', linkedinUrl: LINKEDIN_ADA } },
    'the word alone': { ...sound, evidence: { kind: 'lookup' } },
    'no answer saved': without('match'),
    'no name saved': without('name'),
    'no handle saved': without('handle'),
    'no address saved': without('linkedinUrl'),
    'no person named': without('person'),
    // What the answer has to have said, and did not.
    'an answer that is not a record': saying({ match: 'found' }),
    'an answer that is a list': saying({ match: [TIE] }),
    'an answer that is null': saying({ match: null }),
    'no list of cautions': matched({ flags: undefined }),
    'a null in place of the list': matched({ flags: null }),
    'a word in place of the list': matched({ flags: 'none' }),
    'a record in place of the list': matched({ flags: {} }),
    'a caution': matched({ flags: ['name_partial'] }),
    'a caution nobody has a name for': matched({ flags: ['something_new'] }),
    'a list holding nothing readable': matched({ flags: [null] }),
    'two accounts': matched({ candidates: 2 }),
    'a count that is not a number': matched({ candidates: '1' }),
    'an ambiguous answer': matched({ status: 'ambiguous' }),
    'matched by name and company': matched({ anchor: 'name_and_company' }),
    'an address the record does not carry': matched({ linkedin: 'not_in_record' }),
    'part of the name': matched({ name: 'partial' }),
    // What has to agree with the record it is saved on.
    'an answer for another handle': saying({ handle: 'somebody_else' }),
    'a record that is not a handle': { ...sound, handle: '@lookedup' },
    'another name asked about': saying({ name: 'Ada Byron' }),
    'half a name asked about': { ...saying({ name: 'Ada' }), person: 'Ada' },
    'another name saved beside it': { ...sound, person: 'Ada Byron' },
    'another profile asked about': saying({ linkedinUrl: LINKEDIN_ADA + '-2' }),
    'an address that only contains hers': saying({ linkedinUrl: 'https://example.com/?next=' + LINKEDIN_ADA }),
    'a person the account does not hold': saying({ person: 'nobody' }),
    'a key that is no person': saying({ person: 'constructor' }),
    'the company’s own account': { ...sound, owner: 'account' },
    // What a later answer did to it.
    'a tie that was withdrawn': saying({ withdrawn: { at: AT, runId: 'a-later-run', why: 'answer_changed' } }),
    'a tie marked withdrawn with nothing said': saying({ withdrawn: null }),
  };
  for (const [why, record] of Object.entries(short)) assert.deepEqual([stands(record), rule.standingOf(record, people)], [false, 'candidate'], why);

  // And what the account can have changed since: her name, her address, or that she is on it at all.
  const since = {
    'she is on the account under another name': { ...people, ada: { ...people.ada, name: 'Ada King' } },
    'the account holds another address for her': { ...people, ada: { ...people.ada, linkedinUrl: LINKEDIN_ADA + '-2' } },
    'the account holds no address for her': { ...people, ada: { name: 'Ada Lovelace' } },
    'she is no longer on the account': { grace: people.grace },
    'her key now names somebody else': { ...people, ada: people.grace },
  };
  for (const [why, among] of Object.entries(since)) assert.equal(stands(sound, among), false, why);

  // What rests on it follows. Her post is hers while the tie holds. Under any of the above it is a post
  // on a candidate: the finding that cites it is withheld whole, and so is what was drafted from it.
  const signals = { findings: [{ id: 'her-own-words', sources: [{ canonical: 'x.com/lookedup/status/190', publisher: 'X', relation: 'employee_statement', author: { name: 'Ada Lovelace', key: 'ada' } }] }, { id: 'from-the-blog', sources: [{ canonical: 'example.com/blog', publisher: 'example.com', relation: 'company_engineering' }] }], tools: [] };
  const outreach = { findings: ['her-own-words'] };
  assert.equal(rule.readableSignals(signals, [sound], people), signals);
  assert.equal(rule.outreachWithheld(outreach, rule.withheldRecords(signals, [sound], people)), false);
  for (const [why, record] of Object.entries(short).filter(([, record]) => record.handle === 'lookedup')) {
    const withheld = rule.withheldRecords(signals, [record], people);
    assert.deepEqual([withheld, rule.readableSignals(signals, [record], people).findings.map((finding) => finding.id), rule.outreachWithheld(outreach, withheld)], [{ findings: ['her-own-words'], tools: [] }, ['from-the-blog'], true], why);
  }
  for (const [why, among] of Object.entries(since)) assert.deepEqual(rule.withheldRecords(signals, [sound], among), { findings: ['her-own-words'], tools: [] }, why);
  // A public page that ties the same handle stands whatever became of the lookup beside it.
  const paged = { ...sound, evidence: { kind: 'anchor', url: 'https://github.com/ada', anchor: 'GitHub profile', shown: 'Shown.', person: 'ada' } };
  for (const among of Object.values(since)) assert.equal(rule.readableSignals(signals, [paged], among), signals);
});

test('a public page outranks a lookup’s tie and is never traded for one, two lookups that disagree leave the handle nobody’s, and a withdrawn tie stays on the record as a candidate', async () => {
  const domain = 'ranked.example.com';
  await seed(domain, 'Example Systems', [person('ada-lovelace', 'Ada Lovelace', 'Chief Technology Officer'), person('grace-hopper', 'Grace Hopper', 'VP of Engineering')]);
  const tiedTo = (key, name, handle) => ({ handle, owner: 'person', person: name, evidence: { kind: 'lookup', person: key, linkedinUrl: 'https://www.linkedin.com/in/' + key, name, handle, match: TIE } });
  const pageFor = (key, name, handle) => ({ handle, owner: 'person', person: name, evidence: { kind: 'anchor', url: 'https://github.com/' + key, anchor: 'GitHub profile', shown: `${name} gives x.com/${handle} as their X account.`, person: key } });
  const keeping = async (...candidates) => {
    const out = {};
    await updateAccount(domain, (account) => void Object.assign(out, keepHandles(account, candidates)));
    return out;
  };
  const held = async () => {
    const account = await readAccount(domain);
    return { verified: verifiedHandles(account).map((record) => record.handle), candidates: candidateHandles(account).map((record) => record.handle), kinds: Object.fromEntries(xState(account).handles.map((record) => [record.handle, record.evidence.kind])) };
  };

  // A lookup's tie makes a verified handle, listed with how it is known and searched like any other.
  await keeping(tiedTo('ada-lovelace', 'Ada Lovelace', 'ada_tied'), tiedTo('grace-hopper', 'Grace Hopper', 'grace_tied'));
  assert.deepEqual(await held(), { verified: ['ada_tied', 'grace_tied'], candidates: [], kinds: { ada_tied: 'lookup', grace_tied: 'lookup' } });
  assert.equal((await listXHandles(domain)).verified[0].proof, 'A profile lookup answered with this handle from a record that carries Ada Lovelace’s LinkedIn address (https://www.linkedin.com/in/ada-lovelace) and their full name.');
  // A public page then confirms Ada's. The page becomes the evidence, and a lookup that ties the handle
  // again afterwards does not take its place: the confirmation this server read is kept.
  await keeping(pageFor('ada-lovelace', 'Ada Lovelace', 'ada_tied'));
  await keeping(tiedTo('ada-lovelace', 'Ada Lovelace', 'ada_tied'));
  assert.deepEqual((await held()).kinds, { ada_tied: 'anchor', grace_tied: 'lookup' });
  // A provider's profile adds nothing to either, and cannot give one to somebody else.
  assert.equal((await attachProfileHandle(domain, { person: 'ada-lovelace', handle: 'grace_tied', provider: PROVIDER })).attached, false);
  assert.deepEqual((await held()).kinds, { ada_tied: 'anchor', grace_tied: 'lookup' });

  // A second lookup gives Grace's handle to Ada. One index has given one handle to two people, so it is
  // tied to neither: the second is refused, and the first is withdrawn and held as a candidate.
  const second = await keeping(tiedTo('ada-lovelace', 'Ada Lovelace', 'grace_tied'));
  assert.deepEqual([second.saved, second.refused.map((one) => [one.handle, one.contested])], [[], [['grace_tied', true]]]);
  assert.match(second.refused[0].reason, /^Already verified as “Grace Hopper”’s: .* so the handle is nobody’s until a public page says whose it is\.$/);
  assert.deepEqual(await held(), { verified: ['ada_tied'], candidates: ['grace_tied'], kinds: { ada_tied: 'anchor', grace_tied: 'lookup' } });
  const withdrawn = xState(await readAccount(domain)).handles.find((record) => record.handle === 'grace_tied');
  assert.deepEqual([withdrawn.person, withdrawn.evidence.withdrawn.why, withdrawn.evidence.match], ['Grace Hopper', 'given_to_another', TIE]);
  // She is named as holding a candidate, and what the candidate is is not handed on.
  const listed = await listXHandles(domain);
  assert.deepEqual([listed.candidates.map((entry) => entry.key), JSON.stringify(listed).includes('grace_tied')], [['grace-hopper'], false]);
  // A public page that says whose it is settles it, for the person the page names.
  await keeping(pageFor('grace-hopper', 'Grace Hopper', 'grace_tied'));
  assert.deepEqual(await held(), { verified: ['ada_tied', 'grace_tied'], candidates: [], kinds: { ada_tied: 'anchor', grace_tied: 'anchor' } });
  assert.match((await listXHandles(domain)).verified[1].proof, /A private profile lookup suggested the handle, which by itself would not have been enough\.$/);

  // A tie can also be withdrawn by the lookup's own later answer. Only a handle still held on a lookup,
  // for the person named, is touched: one a public page confirms is left as it is.
  await keeping(tiedTo('grace-hopper', 'Grace Hopper', 'grace_second'));
  const touched = [];
  await updateAccount(domain, (account) => void touched.splice(0, 9, withdrawLookup(account, 'grace_tied', 'grace-hopper', 'answer_changed'), withdrawLookup(account, 'grace_second', 'ada-lovelace', 'answer_changed'), withdrawLookup(account, 'GRACE_second', 'grace-hopper', 'answer_changed')));
  assert.deepEqual([touched, await held()], [[false, false, true], { verified: ['ada_tied', 'grace_tied'], candidates: ['grace_second'], kinds: { ada_tied: 'anchor', grace_tied: 'anchor', grace_second: 'lookup' } }]);
  // The lookup's later answer for the same person takes the withdrawn one's place when it ties again.
  await keeping(tiedTo('grace-hopper', 'Grace Hopper', 'grace_second'));
  assert.deepEqual((await held()).verified, ['ada_tied', 'grace_tied', 'grace_second']);

  // Nothing above was asked of the account as it stands later. Grace's LinkedIn address on the account
  // changes: the tie was to the other address, so the handle held on it is a candidate from that moment,
  // with nothing rewritten. The handle the page confirms is still hers.
  await updateAccount(domain, (account) => void (account.people['grace-hopper'].linkedinUrl = 'https://www.linkedin.com/in/grace-hopper-2'));
  assert.deepEqual(await held(), { verified: ['ada_tied', 'grace_tied'], candidates: ['grace_second'], kinds: { ada_tied: 'anchor', grace_tied: 'anchor', grace_second: 'lookup' } });
  assert.equal('withdrawn' in xState(await readAccount(domain)).handles.at(-1).evidence, false);
  // A post saved as her own words on it is withheld by the agent. She still holds a handle a page
  // confirms, so the public check is owed nothing for this one, as for any second candidate.
  await updateAccount(domain, (account) => {
    account.signals = { status: 'available', runId: account.run.id, startedAt: account.run.startedAt, orgs: [], tools: [], findings: [{ id: 'on-a-lapsed-tie', title: 'A stand-in finding', summary: 'What the post says.', kind: 'Engineering work', strength: 'moderate', people: [{ name: 'Grace Hopper', key: 'grace-hopper' }], sources: [cited('https://x.com/grace_second/status/1900000000000000009', 'X', 'employee_statement', { name: 'Grace Hopper', key: 'grace-hopper' }, 'A stand-in for a post.')], ...stamp }] };
  });
  const lapsed = await readAccount(domain);
  assert.deepEqual([signals.withheldSignals(lapsed), signals.standingSignals(lapsed).findings, groupOnX(lapsed, {}).candidatesUnchecked], [{ findings: ['on-a-lapsed-tie'], tools: [] }, [], []]);
  // With the address put back, the tie holds again and the finding is read again, as it was saved.
  await updateAccount(domain, (account) => void (account.people['grace-hopper'].linkedinUrl = 'https://www.linkedin.com/in/grace-hopper'));
  const back = await readAccount(domain);
  assert.deepEqual([signals.withheldSignals(back), signals.standingSignals(back) === back.signals], [{ findings: [], tools: [] }, true]);
});

test('what X’s embed service returns is read for one account’s own bio and links, and nobody else’s', () => {
  const html = embed({ handle: 'benjaminbrandt', name: 'Ben Brandt', bio: 'Rust Engineer at Zed', links: ['https://benjaminbrandt.com'], reposted: { screen_name: 'somebodyelse', description: 'Engineer at Elsewhere', entities: { url: { urls: [{ expanded_url: 'https://elsewhere.example.org' }] } } } });
  assert.deepEqual(embeddedProfile(html, 'BenjaminBrandt'), { handle: 'benjaminbrandt', bio: 'Rust Engineer at Zed', links: ['https://benjaminbrandt.com'] });
  // An account that only reposted somebody is not read as that somebody.
  const quiet = embed({ handle: 'quiet_account', name: 'Quiet', bio: 'Posts.', reposted: { screen_name: 'benjaminbrandt', description: 'Rust Engineer at Zed', entities: { url: { urls: [{ expanded_url: 'https://benjaminbrandt.com' }] } } } });
  assert.deepEqual(embeddedProfile(quiet, 'quiet_account'), { handle: 'quiet_account', bio: 'Posts.', links: [] });
  // A page with no data in it, or with none for the account asked for, is no profile.
  assert.deepEqual([embeddedProfile('<html><body>Sign in to X</body></html>', 'benjaminbrandt'), embeddedProfile('<script id="__NEXT_DATA__" type="application/json">{not json</script>', 'benjaminbrandt'), embeddedProfile(html, 'nobody_here')], [null, null, null]);
});

// ---------------------------------------------------------------- The fixture account
const ZED = 'zed.dev';
const TEAM = 'https://zed.dev/team';
// The team page as this server's reader returns it: the names, and none of the icon links under them.
const TEAM_NAMES = '# Team\n\n### Antonio Scandurra\n\nCo-founder\n\n### Anthony Eid\n\nEngineer\n\n### Ben Brandt\n\nEngineer\n\n## Company\n\n[Docs](/docs)\n';
// The second copy of the same page keeps the links: each person's accounts, in that person's block.
const TEAM_COPY =
  '# Team\n\n### Antonio Scandurra\n\nCo-founder\n\n[](https://x.com/as__cii) [](https://github.com/as-cii)\n\n' +
  '### Anthony Eid\n\nEngineer\n\n[](https://x.com/twanthedev) [](https://github.com/Anthony-Eid)\n\n' +
  '### Ben Brandt\n\nEngineer\n\n[](https://github.com/benbrandt)\n\n## Company\n\n[Docs](/docs)\n';
const viaCopy = 'Context.dev, through Deepline';
// The four handles as the record held them before: two the company's own page links under a name, and two
// that only a provider's profile states.
const held = (record, runId) => ({ ...record, verifiedAt: AT, runId });
const preexisting = (runId) => [
  held({ handle: 'as__cii', owner: 'person', person: 'Antonio Scandurra', evidence: { kind: 'page', url: TEAM, tie: 'card', shown: 'Antonio Scandurra … A link with no text → x.com/as__cii', section: 'Team', via: viaCopy } }, runId),
  held({ handle: 'twanthedev', owner: 'person', person: 'Anthony Eid', evidence: { kind: 'page', url: TEAM, tie: 'card', shown: 'Anthony Eid … A link with no text → x.com/twanthedev', section: 'Team', via: viaCopy } }, runId),
  held({ handle: 'benjaminbrandt', owner: 'person', person: 'Ben Brandt', evidence: { kind: 'profile', provider: PROVIDER, person: 'ben-brandt', profileUrl: 'https://www.linkedin.com/in/ben-brandt' } }, runId),
  held({ handle: 'chrisbiscardi', owner: 'person', person: 'Chris Biscardi', evidence: { kind: 'profile', provider: PROVIDER, person: 'chris-biscardi', profileUrl: 'https://www.linkedin.com/in/chris-biscardi' } }, runId),
];
// What the account's signals rest on: a post on each of the two handles the page links, and the company's
// own page. Neither provider-stated handle is the source of anything.
const cited = (url, publisher, relation, author, passage) => ({ url, canonical: url.replace('https://', ''), publisher, date: '2026-11-20', passage, author, relation, supports: 'What the source says about the work.', readAt: AT, checked: 'page' });
const POSTS = {
  antonio: cited('https://x.com/as__cii/status/1900000000000000001', 'X', 'employee_statement', { name: 'Antonio Scandurra', key: 'antonio-scandurra' }, 'A stand-in for a post about the work in hand.'),
  anthony: cited('https://x.com/twanthedev/status/1900000000000000002', 'X', 'employee_statement', { name: 'Anthony Eid', key: 'anthony-eid' }, 'A stand-in for a post about a tool in use.'),
  blog: cited('https://zed.dev/blog/a-stand-in-post', 'zed.dev', 'company_engineering', undefined, 'A stand-in for a passage on the company’s own blog.'),
};
const stamp = { recordedAt: AT, confirmedAt: AT, runId: 'an-earlier-run' };
const MESSAGE = 'Antonio leads the work the first finding describes. Ask what is still open in it.';

test('before and after on a record like the hosted one: the two handles the page links stand, the two a provider stated become candidates, and every finding reads as it did', async () => {
  await seed(ZED, 'Zed', [person('antonio-scandurra', 'Antonio Scandurra', 'Co-founder'), person('anthony-eid', 'Anthony Eid', 'Engineer'), person('ben-brandt', 'Ben Brandt', 'Engineer'), person('chris-biscardi', 'Chris Biscardi', 'Engineer')], (account) => {
    account.x = { handles: preexisting(account.run.id), searches: [] };
    account.signals = {
      status: 'available',
      runId: account.run.id,
      startedAt: account.run.startedAt,
      // The GitHub accounts as the hosted record held them. An earlier run took the first two for the
      // company's because a page of its site linked them: a path GitHub serves pictures from, and a
      // contributor's own profile. The company's organisation comes after them, tied to the domain by
      // GitHub's own profile of it. Only that one stands (lib/github-orgs.ts), so only its members are
      // ever listed below, where the first two used to be asked instead.
      orgs: [
        { name: 'identicons', confirmed: 'site', checkedAt: AT },
        { name: 'localcc', confirmed: 'site', checkedAt: AT },
        { name: 'zed-industries', website: 'https://zed.dev', confirmed: 'profile', checkedAt: AT },
      ],
      findings: [
        { id: 'work-in-hand', title: 'A stand-in finding from a founder’s post', summary: 'What the post says about the work in hand.', kind: 'Engineering work', strength: 'moderate', people: [{ name: 'Antonio Scandurra', key: 'antonio-scandurra' }], sources: [POSTS.antonio, POSTS.blog], ...stamp },
        { id: 'from-the-blog', title: 'A stand-in finding from the company’s own blog', summary: 'What the blog says.', kind: 'Engineering work', strength: 'weak', people: [], sources: [POSTS.blog], ...stamp },
      ],
      tools: [{ id: 'a-tool--engineering', name: 'A tool', category: 'Coding agent', team: 'Engineering', adoption: 'in_use', use: 'What the post says it is used for.', people: [{ name: 'Anthony Eid', key: 'anthony-eid' }], questions: [], sources: [POSTS.anthony], ...stamp }],
    };
    account.outreach = { person: 'antonio-scandurra', message: MESSAGE, findings: ['work-in-hand'], at: AT, runId: 'an-earlier-run' };
  });
  const account = await readAccount(ZED);

  // Before, every handle on the record was searched and attributed. Now only the two that a page of the
  // company's own site ties to a person are, on the same evidence and with the same proof as before.
  assert.deepEqual(xState(account).handles.map((record) => record.handle), ['as__cii', 'twanthedev', 'benjaminbrandt', 'chrisbiscardi']);
  assert.deepEqual([verifiedHandles(account).map((record) => record.handle), candidateHandles(account).map((record) => record.handle)], [['as__cii', 'twanthedev'], ['benjaminbrandt', 'chrisbiscardi']]);
  const listed = await listXHandles(ZED);
  assert.deepEqual(listed.verified.map((entry) => [entry.handle, entry.key, entry.buyingGroup, entry.proof]), [
    ['as__cii', 'antonio-scandurra', true, `${TEAM} links to it in the block under “Antonio Scandurra”. The link is from a second copy of that page (${viaCopy}), and the name is on the page as this server read it.`],
    ['twanthedev', 'anthony-eid', true, `${TEAM} links to it in the block under “Anthony Eid”. The link is from a second copy of that page (${viaCopy}), and the name is on the page as this server read it.`],
  ]);
  // The other two are named as holding a candidate, and what the candidate is is not handed on.
  assert.deepEqual(listed.candidates.map((entry) => [entry.key, entry.name]), [['ben-brandt', 'Ben Brandt'], ['chris-biscardi', 'Chris Biscardi']]);
  for (const hidden of ['benjaminbrandt', 'chrisbiscardi']) assert.equal(JSON.stringify(listed).includes(hidden), false, hidden);
  const reach = groupOnX(account, {});
  assert.deepEqual([reach.people.map((entry) => [entry.key, entry.handle, entry.handleLookup]), reach.candidatesUnchecked, reach.handleNotLookedUp], [[['antonio-scandurra', true, 'has_handle'], ['anthony-eid', true, 'has_handle'], ['ben-brandt', false, 'candidate'], ['chris-biscardi', false, 'candidate']], ['Ben Brandt', 'Chris Biscardi'], []]);

  // Neither provider-stated handle was the source of anything, so nothing is withheld. The signals are
  // the very record that was saved, the tool and the recommendation with them, and the page reads the
  // same record by the same rule.
  assert.deepEqual(signals.withheldSignals(account), { findings: [], tools: [] });
  assert.equal(signals.standingSignals(account), account.signals);
  const back = signals.signalsReadback(account);
  assert.deepEqual([back.findings.map((entry) => entry.id).sort(), back.tools.map((entry) => entry.id), 'withheld' in back], [['from-the-blog', 'work-in-hand'], ['a-tool--engineering'], false]);
  assert.deepEqual([signals.standingOutreach(account).message, signals.standingOutreach(account).findings], [MESSAGE, ['work-in-hand']]);
  assert.equal(rule.readableSignals(account.signals, account.x.handles, account.people), account.signals);

  // Had one of them been the source of a finding, that finding would have been read as a person's own
  // words on a provider's word alone. It is withheld, and what the others rest on is untouched.
  const leaked = structuredClone(account);
  leaked.signals.findings.push({ id: 'on-a-provider’s-word', title: 'A stand-in finding from a post on a provider-stated handle', summary: 'What the post was said to show.', kind: 'Engineering work', strength: 'strong', people: [{ name: 'Chris Biscardi', key: 'chris-biscardi' }], sources: [cited('https://x.com/chrisbiscardi/status/1900000000000000003', 'X', 'employee_statement', { name: 'Chris Biscardi', key: 'chris-biscardi' }, 'A stand-in for a post.')], ...stamp });
  assert.deepEqual([signals.withheldSignals(leaked), signals.standingSignals(leaked).findings.map((entry) => entry.id)], [{ findings: ['on-a-provider’s-word'], tools: [] }, ['work-in-hand', 'from-the-blog']]);
});

test('a saved candidate is checked against public pages alone: the one an employer-anchored profile and the account’s own bio tie to the person is confirmed, and the one nothing on the employer’s side ties stays a candidate', async () => {
  web.set(TEAM, TEAM_NAMES);
  pageCopies.set(TEAM, TEAM_COPY);
  // The site Ben Brandt's GitHub profile gives. It names him and links no X account.
  web.set('https://benjaminbrandt.com/', '# Ben Brandt\n\nNotes on Rust and text editors.\n');
  // The site @chrisbiscardi links. It names him, and links another site and a GitHub account.
  web.set('https://christopherbiscardi.com/', '# Chris Biscardi\n\n[Rust Adventure](https://rustadventure.dev) [GitHub](https://github.com/ChristopherBiscardi)\n');
  github.members = { 'zed-industries': ['as-cii', 'Anthony-Eid', 'benbrandt'] };
  github.users = { benbrandt: { name: 'Ben Brandt', company: '@zed-industries', blog: 'benjaminbrandt.com', twitter_username: null } };
  Object.assign(xAccounts, {
    benjaminbrandt: { handle: 'benjaminbrandt', name: 'Ben Brandt', bio: 'Rust Engineer at Zed', links: ['https://benjaminbrandt.com'] },
    chrisbiscardi: { handle: 'chrisbiscardi', name: 'Chris Biscardi', bio: '', links: ['https://christopherbiscardi.com', 'https://rustadventure.dev'] },
    // Stand-ins for accounts that are not his: one under his GitHub login, one that shows his name and
    // names the company, and one that links his site and says nothing of where its owner works.
    benbrandt: { handle: 'benbrandt', name: 'Ben Brandt', bio: 'Photographs of mountains.', links: ['https://photos.example.org'] },
    ben_brandt_eng: { handle: 'ben_brandt_eng', name: 'Ben Brandt', bio: 'Ben Brandt. Engineer at Zed.', links: [] },
    bb_site_only: { handle: 'bb_site_only', name: 'bb', bio: 'I write Rust.', links: ['https://benjaminbrandt.com'] },
  });
  const deps = { read, http, copy };

  // A refresh reads the team page again. The two handles it links stand as they did, and the same read
  // keeps the GitHub account the page puts under each name: the company's own word for whose it is.
  const page = await verifyPageHandles(ZED, TEAM, deps);
  assert.deepEqual([page.people.map((entry) => [entry.handle, entry.key]), copies], [[['as__cii', 'antonio-scandurra'], ['twanthedev', 'anthony-eid']], [TEAM]]);
  let account = await readAccount(ZED);
  assert.deepEqual(xState(account).github.map((link) => [link.login, link.person, link.url, link.tie, link.via]), [['as-cii', 'Antonio Scandurra', TEAM, 'card', viaCopy], ['Anthony-Eid', 'Anthony Eid', TEAM, 'card', viaCopy], ['benbrandt', 'Ben Brandt', TEAM, 'card', viaCopy]]);
  assert.deepEqual([verifiedHandles(account).map((record) => record.handle), candidateHandles(account).map((record) => record.handle)], [['as__cii', 'twanthedev'], ['benjaminbrandt', 'chrisbiscardi']]);

  // An X account is taken at its own word only when it carries both facts the employer-anchored profile
  // establishes. One that sits under his GitHub login, one that shows his name and names the company,
  // one that links his site and names no employer, and one X does not return, are not his.
  const check = (handle) => corroborateXCandidate(candidateFor(ZED, 'Zed', 'ben-brandt', 'Ben Brandt', handle), deps);
  const NO_SITE = { verified: false, reason: 'Their GitHub profile states no X account, and the X account’s own profile does not link the site their GitHub profile links.' };
  assert.deepEqual(await check('benbrandt'), NO_SITE);
  assert.deepEqual(await check('ben_brandt_eng'), NO_SITE);
  assert.deepEqual(await check('bb_site_only'), { verified: false, reason: 'The X account’s own profile links the site their GitHub profile links and does not name the company, so nothing ties it to them as somebody who works there.' });
  assert.deepEqual(await check('nobody_here'), { verified: false, reason: 'Their GitHub profile states no X account, the site it links does not tie this one to them, and X returned no profile under the handle to compare.' });
  // None of that wrote a handle, and the organisation's members were not listed for him: the page's link
  // was the tie.
  assert.deepEqual([xState(await readAccount(ZED)).handles.length, asked.filter((entry) => entry.startsWith('api.github.com/'))], [4, ['api.github.com/users/benbrandt']]);

  // The check of the candidates themselves. It is handed no name and no handle, and asks no provider.
  const round = await checkCandidates(ZED, { ...deps, corroborate: corroborateXCandidate });
  assert.deepEqual([round.status, round.asked, candidateLabel(round)], ['done', ['ben-brandt', 'chris-biscardi'], '2 candidates checked, 1 confirmed']);
  const ended = Object.fromEntries(round.people.map((entry) => [entry.key, entry]));
  // Ben Brandt: the company's page links his GitHub account under his name, that profile gives his site,
  // and the X account's own bio links the same site and names the company.
  assert.deepEqual(ended['ben-brandt'], { key: 'ben-brandt', name: 'Ben Brandt', outcome: 'verified', detail: 'A provider’s profile suggested an X handle, and an independent public page confirms it is theirs.', handle: 'benjaminbrandt', next: 'none' });
  // Chris Biscardi: nothing on the employer's side ties a GitHub account or a site to him, so there is
  // nothing to hold the X account's own word to. It stays a candidate, said to be unconfirmed.
  assert.deepEqual(ended['chris-biscardi'], {
    key: 'chris-biscardi',
    name: 'Chris Biscardi',
    outcome: 'unconfirmed',
    detail: 'A provider’s profile suggests an X handle for them, and nothing independent and public ties it to them, so it is not used. No public member of github.com/zed-industries shows that name on their GitHub profile.',
    next: 'none',
  });
  assert.equal(JSON.stringify(round).includes('chrisbiscardi'), false);
  // His X account was never opened, and neither was the site it links: an account's own word is not
  // even read until something on the employer's side gives it something to match.
  assert.deepEqual([xAsked().sort(), reads.filter((url) => url.includes('christopherbiscardi') || url.includes('rustadventure'))], [['bb_site_only', 'ben_brandt_eng', 'benbrandt', 'benjaminbrandt', 'nobody_here'], []]);

  // The confirmed handle now stands on the page that confirmed it, and the provider that first stated it
  // is kept beside it. The other is still the candidate it was, with where it came from.
  account = await readAccount(ZED);
  const [, , bens, chrises] = xState(account).handles;
  assert.deepEqual([bens.handle, bens.evidence, bens.suggested.by, bens.suggested.at], [
    'benjaminbrandt',
    { kind: 'anchor', url: 'https://github.com/benbrandt', anchor: 'professional bio', shown: 'Ben Brandt (github.com/benbrandt, which zed.dev/team links under their name) links benjaminbrandt.com on GitHub, and x.com/benjaminbrandt links the same site and names the company in its own bio.', person: 'ben-brandt' },
    PROVIDER,
    AT,
  ]);
  assert.deepEqual([chrises.handle, chrises.evidence.kind, chrises.evidence.provider, 'suggested' in chrises], ['chrisbiscardi', 'profile', PROVIDER, false]);
  assert.deepEqual([verifiedHandles(account).map((record) => record.handle), candidateHandles(account).map((record) => record.handle)], [['as__cii', 'twanthedev', 'benjaminbrandt'], ['chrisbiscardi']]);
  const listed = await listXHandles(ZED);
  assert.match(listed.verified.at(-1).proof, /^An independent public page ties this handle to Ben Brandt: https:\/\/github\.com\/benbrandt \(professional bio\)\. A provider’s profile \(Crustdata, through Deepline\) suggested the handle, which by itself would not have been enough\.$/);
  const reach = groupOnX(account, {});
  assert.deepEqual([reach.people.slice(2).map((entry) => [entry.key, entry.handle, entry.handleLookup]), reach.candidatesUnchecked], [[['ben-brandt', true, 'has_handle'], ['chris-biscardi', false, 'candidate']], []]);

  // Nothing personal was kept: not the bio, nothing of GitHub's answer beyond the four fields, and no
  // address. What was spent is a few public reads, and nothing was bought: one copy of the team page,
  // which find_x_handles asked for, and no lookup of anybody.
  const record = JSON.stringify(account);
  for (const never of ['Rust Engineer', 'mail.example', 'Somewhere Private', 'never read', 'photos.example.org', 'ben_brandt_eng', 'bb_site_only']) assert.equal(record.includes(never), false, never);
  const spent = account.run.lookups;
  assert.deepEqual([spent.xIdentityProfiles, spent.xIdentityReads, spent.githubReads, spent.xPageCopies, spent.xProfileLookups, spent.email, spent.phone, copies.length], [5, 2, 2, 1, undefined, 0, 0, 1]);

  // Called again in the run, nobody is due, and nothing is read.
  const [calls, pages] = [asked.length, reads.length];
  const again = await checkCandidates(ZED, { ...deps, corroborate: corroborateXCandidate });
  assert.deepEqual([again.status, asked.length, reads.length, candidateLabel(again)], ['nothing_to_do', calls, pages, 'No candidate left to check']);
  assert.deepEqual(again.people.map((entry) => [entry.key, entry.outcome, entry.handle, entry.next]), [['chris-biscardi', 'unconfirmed', undefined, 'none'], ['ben-brandt', 'verified', 'benjaminbrandt', 'none']]);

  // A refresh is a new run. The candidate that was not confirmed is checked again by itself, from public
  // pages, with no provider asked: it was saved in an earlier run, and that costs nothing to take up.
  await updateAccount(ZED, (saved) => {
    saved.run = { ...newRun('refresh', 'agent', 'test model'), status: 'running' };
  });
  assert.deepEqual(groupOnX(await readAccount(ZED), {}).candidatesUnchecked, ['Chris Biscardi']);
  const refreshed = await checkCandidates(ZED, { read, http, corroborate: corroborateXCandidate });
  assert.deepEqual([refreshed.status, refreshed.asked, asked.slice(calls), copies.length], ['done', ['chris-biscardi'], ['api.github.com/orgs/zed-industries/public_members'], 1]);
  assert.deepEqual(refreshed.people.map((entry) => [entry.key, entry.outcome, entry.handle]), [['chris-biscardi', 'unconfirmed', undefined]]);
  assert.deepEqual(verifiedHandles(await readAccount(ZED)).map((record) => record.handle), ['as__cii', 'twanthedev', 'benjaminbrandt']);
});

test('a page of the company’s own site upgrades a candidate, a provider’s profile never downgrades a page, and neither outvotes the other’s person', async () => {
  const domain = 'upgrade.example.com';
  const [team, about] = [`https://${domain}/team`, `https://${domain}/about`];
  await seed(domain, 'Example Systems', [person('mira-stone', 'Mira Stone', 'Staff Engineer'), person('ada-lovelace', 'Ada Lovelace', 'Chief Technology Officer')]);
  const provider = (key, handle) => attachProfileHandle(domain, { person: key, handle, provider: PROVIDER, profileUrl: 'https://www.linkedin.com/in/' + key });
  const record = async (handle) => xState(await readAccount(domain)).handles.find((entry) => entry.handle === handle);

  // A provider's profile states Mira's handle. It is held as her candidate.
  assert.equal((await provider('mira-stone', 'mirastone')).attached, true);
  assert.deepEqual([(await record('mirastone')).evidence.kind, verifiedHandles(await readAccount(domain)).length], ['profile', 0]);
  // The company's own team page is read afterwards, and links the same handle under her name. The page
  // becomes the evidence, and where the handle first came from stays with it.
  web.set(team, '# Team\n\n### Mira Stone\n\nStaff Engineer\n\n[X](https://x.com/mirastone)\n\n## Offices\n\nLondon\n');
  const first = await verifyPageHandles(domain, team, { read, copy });
  assert.deepEqual(first.people.map((entry) => [entry.handle, entry.key]), [['mirastone', 'mira-stone']]);
  const upgraded = await record('mirastone');
  assert.deepEqual([upgraded.evidence.kind, upgraded.evidence.url, upgraded.suggested.by, verifiedHandles(await readAccount(domain)).map((entry) => entry.handle), (await listXHandles(domain)).candidates], ['page', team, PROVIDER, ['mirastone'], undefined]);

  // A provider's profile that states it again adds nothing, and one that gives it to somebody else is refused.
  assert.equal((await provider('mira-stone', 'mirastone')).attached, true);
  assert.deepEqual([(await record('mirastone')).evidence.kind, (await record('mirastone')).verifiedAt], ['page', upgraded.verifiedAt]);
  const other = await provider('ada-lovelace', 'mirastone');
  assert.equal(other.attached, false);
  assert.match(other.reason, /^Already verified as “Mira Stone”’s: /);

  // A provider's profile gives Mira a second handle, which is really Ada's. The company's own page then
  // links it under Ada's name. A provider's profile is no evidence to set against a page, so it is Ada's.
  assert.equal((await provider('mira-stone', 'ada_builds')).attached, true);
  web.set(about, '# About\n\n### Ada Lovelace\n\nChief Technology Officer\n\n[X](https://x.com/ada_builds)\n\n## Offices\n\nLondon\n');
  const second = await verifyPageHandles(domain, about, { read, copy });
  assert.deepEqual(second.people.map((entry) => [entry.handle, entry.key]), [['ada_builds', 'ada-lovelace']]);
  const adas = await record('ada_builds');
  assert.deepEqual([adas.person, adas.evidence.kind, 'suggested' in adas, candidateHandles(await readAccount(domain)).length], ['Ada Lovelace', 'page', false, 0]);
});

test('the specialist has one tool for the check, which takes no name and no handle from a model, and is told what a candidate is', () => {
  const tool = text('../agent/subagents/signals/tools/check_x_candidates.ts');
  assert.ok(tool.includes('execute: ({ domain }, ctx) => checkCandidates(domain, { ...signalDeps(ctx), corroborate: corroborateXCandidate }),'));
  assert.deepEqual(Object.keys(xTools.check_x_candidates.inputSchema.shape), ['domain']);
  assert.match(xTools.check_x_candidates.description, /It asks no provider and buys nothing, so a candidate saved in an earlier run is checked here at no provider’s cost/);
  assert.match(xTools.check_x_candidates.description, /A matching name, a handle that looks like the name, and two providers that agree confirm nothing/);
  assert.match(xTools.find_x_handles.description, /what a provider’s profile states is a candidate and not a verified handle/);
  assert.match(xTools.discover_x_profiles.description, /two indexes can carry the same record/);
  // The round asks no provider and buys nothing: it has no way to.
  const round = text('../lib/x-candidates.ts');
  assert.doesNotMatch(round, /runPlay|deepline\.ts|PROFILE_LOOKUP|attachGroupProfiles|discoverGroupProfiles|candidateEmail|fetch\(/);
  assert.deepEqual([candidateLimits.perCall, candidateLimits.together, candidateLimits.attempts], [8, 3, 2]);
  const guide = text('../agent/subagents/signals/instructions.md');
  assert.ok(guide.includes('**`check_x_candidates`**'));
  assert.match(guide, /A handle that only a data provider’s profile of a person states is not verified\. It is a candidate/);
  assert.match(guide, /If `candidatesUnchecked` names anyone/);
  assert.match(text('../agent/instructions.md'), /`candidatesUnchecked` names whoever holds one that has not been checked against public pages in this run/);
  // Nothing in the code knows an account or a person: the fixture above is in this file alone.
  for (const source of [text('../lib/x-authorship.ts'), text('../lib/x-candidates.ts'), text('../lib/x-identity.ts'), text('../lib/x-handles.ts'), guide, xTools.check_x_candidates.description]) assert.doesNotMatch(source, /\bZed\b|zed\.dev|zed-industries|benjaminbrandt|benbrandt|biscardi|rustadventure|as__cii|twanthedev/i);
});
