// Which GitHub accounts stand as a company's own (lib/github-orgs.ts), and what follows from that: which
// repositories can be cited as the company's, and whose public members a person's profile is looked for
// among. Nothing here reaches GitHub or the web: GitHub's API is a stand-in and pages are a map of text.
//
// The first company, its people, its pages and every GitHub account beside it are invented. The second
// record is a fixture from what a replay of a real account showed: its saved record held `identicons` and
// `localcc` as the company's, each on nothing but a link from a page of its site, ahead of its real
// organisation, zed-industries, whose GitHub profile gives zed.dev. The person, the repository and the
// file contents put under those names here are stand-ins.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

for (const name of ['VERCEL', 'ACCOUNT_STORE', 'RESEARCH_MODEL', 'GITHUB_TOKEN', 'RESEARCH_MAX_SOURCE_READS', 'RESEARCH_MAX_GITHUB_READS']) delete process.env[name];
process.env.ACCOUNT_STORE_DIR = join(mkdtempSync(join(tmpdir(), 'github-orgs-test-')), 'accounts');

const { emptyAccount, newRun, readAccount, updateAccount } = await import('../lib/store.ts');
const orgs = await import('../lib/github-orgs.ts');
const signals = await import('../lib/signals.ts');
const { signalTools } = await import('../lib/signal-tools.ts');
const { corroborateXCandidate, corroborationStanding } = await import('../lib/x-identity.ts');

const text = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

// ---------------------------------------------------------------- Stand-ins
const web = new Map();
const reads = [];
const read = async (url) => {
  reads.push(url);
  if (!web.has(url)) throw new Error('The page returned 404.');
  return { content: web.get(url), url };
};
// GitHub's API, by path. What it does not hold, it has no such thing: a person's account is no organisation.
const github = {};
const asked = [];
const http = async (address) => {
  const { host, pathname } = new URL(address);
  assert.equal(host, 'api.github.com', 'no other host is asked directly');
  asked.push(pathname);
  return pathname in github ? Response.json(github[pathname]) : new Response('{"message":"Not Found"}', { status: 404 });
};
const deps = { read, http };

const AT = '2026-12-01T09:00:00.000Z';
// An account in an open run.
const seed = (domain, name, more = () => {}) =>
  updateAccount(
    domain,
    (account) => {
      account.run.status = 'running';
      account.identity = { ...account.identity, status: 'resolved', name };
      more(account);
    },
    () => emptyAccount(domain, newRun('first', 'agent', 'test model')),
  );
// A file cited as being in the company's own repository.
const file = (owner, repo, passage) => ({ url: `https://github.com/${owner}/${repo}/blob/HEAD/AGENTS.md`, passage, relation: 'own_repository', supports: 'The repository is set up for a coding agent.' });
const raw = (owner, repo) => `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/AGENTS.md`;
const tool = (sources) => ({ name: 'Coding agents', category: 'Coding agent', team: 'Not stated', adoption: 'in_use', use: 'The repository carries instructions that coding agents read.', sources });
const refusedOwners = (published) => published.leftOut.map((entry) => entry.reason.match(/^The GitHub organisation “([^”]+)” is not confirmed as this company’s/)?.[1]).sort();

// ---------------------------------------------------------------- An invented company
const NORTHWIND = 'northwind.example.com';
const COMPANY = { domain: NORTHWIND, name: 'Northwind Robotics' };
const OPEN_SOURCE = `https://${NORTHWIND}/engineering/open-source`;
const ABOUT = `https://${NORTHWIND}/about`;
const TALK = 'https://conf.example.org/2026/talks/northwind-fleet';
// One page of the company's own site, linking GitHub the ways a real one does: its own organisation, a
// contributor's profile, the project it depends on, a fork under its own organisation, a sample kept in
// somebody else's account, and pages of GitHub's own.
const PAGE =
  '# Open source at Northwind\n\n' +
  'Our services are developed in the open on [GitHub](https://github.com/northwind-robotics).\n\n' +
  'Thanks to [Priya Raman](https://github.com/priyaraman) for the scheduler patch. ![](https://github.com/identicons/priyaraman.png)\n\n' +
  'The planner is built on [gridkit](https://github.com/gridkit/gridkit), and the fleet service on [our fork of it](https://github.com/Northwind-Robotics/gridkit-fork).\n\n' +
  'To try it, start from the sample at https://github.com/robot-samples/northwind-starter.\n\n' +
  'See [GitHub Actions](https://docs.github.com/en/actions), [what GitHub offers](https://github.com/features/actions), [our sponsors](https://github.com/sponsors/priyaraman) and [a screenshot](https://github.com/user-attachments/assets/0f0f).\n';

test('a link says where a page points, and an account stands as the company’s only on GitHub’s own profile or on a link together with the company’s name', () => {
  // The accounts the page links, in its order, each once. A page of GitHub's own, a path it serves
  // pictures and attachments from, and another GitHub host are nobody's account.
  assert.deepEqual(orgs.linkedAccounts(PAGE), ['northwind-robotics', 'priyaraman', 'gridkit', 'robot-samples']);
  assert.deepEqual(orgs.linkedAccounts('No link to GitHub here, only the word github.com in a sentence.'), []);

  const standing = (name, confirmed) => orgs.orgStanding({ name, confirmed }, COMPANY);
  // GitHub's own profile of the organisation, listing the company's domain, needs nothing else.
  assert.equal(standing('nw-platform', 'profile'), 'profile');
  // A link from the company's site stands when the account carries the company's name or domain, alone
  // or with a usual prefix or suffix.
  for (const name of ['northwind-robotics', 'Northwind', 'northwind-eng', 'getnorthwind']) assert.equal(standing(name, 'site'), 'site', name);
  // The same link does not stand for a contributor, a dependency, somebody else's sample account, or an
  // account whose name only starts the way the company's does.
  for (const name of ['priyaraman', 'gridkit', 'robot-samples', 'northwind-starter-kits', 'identicons']) assert.equal(standing(name, 'site'), undefined, name);
  // The name alone is a namesake's until something ties it: a record that was only looked up stands on nothing.
  assert.equal(standing('northwind-robotics', undefined), undefined);

  // Those GitHub's own profile ties to the company come first, so a reader that takes the first few
  // takes the firmest, and what does not stand is not among them at all.
  const record = { domain: NORTHWIND, identity: { name: COMPANY.name }, signals: { orgs: [{ name: 'priyaraman', confirmed: 'site' }, { name: 'northwind-eng', confirmed: 'site' }, { name: 'gridkit' }, { name: 'nw-platform', confirmed: 'profile' }] } };
  assert.deepEqual(orgs.ownedOrgs(record).map((org) => org.name), ['nw-platform', 'northwind-eng']);
  assert.deepEqual(orgs.ownedOrgs({ domain: NORTHWIND, identity: {} }), []);
});

test('reading the company’s own page holds the account that carries its name and hands the rest back as candidates: a contributor, a dependency and a sample are not the company’s', async () => {
  await seed(NORTHWIND, COMPANY.name);
  web.set(OPEN_SOURCE, PAGE);
  web.set(TALK, 'A talk about the fleet service. The slides say the code is at https://github.com/northwind-fleet-talk and at [GitHub](https://github.com/northwind-eng).');
  web.set(ABOUT, '# About Northwind\n\nWe build planners for warehouse robots. Find us on [GitHub](https://github.com/northwind-hq).');
  web.set(raw('northwind-robotics', 'fleet'), '# Agent instructions\n\nRun the planner tests before you open a pull request.');

  const page = await signals.readSource(NORTHWIND, OPEN_SOURCE, deps);
  assert.deepEqual([page.read, page.githubOrganisations, page.githubCandidates], [true, ['northwind-robotics'], ['priyaraman', 'gridkit', 'robot-samples']]);
  assert.match(page.organisationsNote, /each is held as the company’s/);
  assert.match(page.candidatesNote, /the link ties none of them to the company: a page links a contributor’s profile, a project it depends on and somebody else’s sample in the same way/);
  assert.match(page.candidatesNote, /look it up with read_github, which confirms it when its profile lists northwind\.example\.com/);
  // Only the one that stands is written to the record. A link alone leaves nothing behind.
  const held = async () => (await readAccount(NORTHWIND)).signals.orgs.map((org) => [org.name, org.confirmed]);
  assert.deepEqual(await held(), [['northwind-robotics', 'site']]);
  // A page on somebody else's site is not the company's word, whatever it links and whatever those are called.
  const talk = await signals.readSource(NORTHWIND, TALK, deps);
  assert.deepEqual([talk.read, 'githubOrganisations' in talk, 'githubCandidates' in talk, await held()], [true, false, false, [['northwind-robotics', 'site']]]);

  // A file is the company's own only in a repository of an account that stands. The contributor's, the
  // dependency's and the sample's are refused before anything of theirs is fetched.
  const published = await signals.publishTool(
    NORTHWIND,
    tool([
      file('northwind-robotics', 'fleet', 'Run the planner tests before you open a pull request.'),
      file('priyaraman', 'dotfiles', 'Claude reads this file before every change it makes.'),
      file('gridkit', 'gridkit', 'Agents working on gridkit read this file first.'),
      file('robot-samples', 'northwind-starter', 'Agents working on the starter read this file first.'),
    ]),
    deps,
  );
  assert.deepEqual([published.published, published.sources, refusedOwners(published)], [true, 1, ['gridkit', 'priyaraman', 'robot-samples']]);
  assert.match(published.leftOut[0].reason, /A link alone confirms nothing\.$/);
  assert.ok(reads.includes(raw('northwind-robotics', 'fleet')));
  assert.ok(!reads.some((url) => /priyaraman|gridkit\/gridkit|robot-samples/.test(url)), 'a file in an account that does not stand is not even fetched');

  // Looking a candidate up is what settles it, and GitHub's answer is the only thing that can confirm one
  // that does not carry the company's name. A contributor's account is no organisation. A dependency's
  // profile gives its own site, and the sample account's gives none.
  Object.assign(github, {
    '/orgs/gridkit': { login: 'gridkit', name: 'gridkit', blog: 'https://gridkit.example.org' },
    '/orgs/robot-samples': { login: 'robot-samples', blog: null },
    '/orgs/northwind-labs': { login: 'northwind-labs', name: 'Northwind Labs', blog: 'https://www.northwind.example.com/' },
    '/orgs/northwind-robotics': { login: 'northwind-robotics', name: 'Northwind Robotics', blog: '' },
    '/orgs/northwind-hq': { login: 'northwind-hq', blog: 'https://northwind-hq.example.net' },
  });
  const contributor = await signals.readGithub(NORTHWIND, { org: 'priyaraman' }, deps);
  assert.deepEqual([contributor.read, contributor.error], [false, 'GitHub has no organisation named “priyaraman”.']);
  const dependency = await signals.readGithub(NORTHWIND, { org: 'gridkit' }, deps);
  assert.deepEqual([dependency.read, dependency.confirmed, dependency.website], [true, false, 'https://gridkit.example.org']);
  assert.match(dependency.note, /Its repositories cannot be cited as the company’s\. A link to it from a page on northwind\.example\.com does not confirm it/);
  const sample = await signals.readGithub(NORTHWIND, { org: 'robot-samples' }, deps);
  assert.deepEqual([sample.confirmed, /its profile lists no website/.test(sample.note)], [false, true]);
  // The official organisation the page never linked is confirmed by its own profile, and the one the page
  // linked keeps standing on the link and its name when its profile gives no website.
  const official = await signals.readGithub(NORTHWIND, { org: 'northwind-labs' }, deps);
  assert.deepEqual([official.confirmed, /profile lists northwind\.example\.com as its website/.test(official.note)], [true, true]);
  const linked = await signals.readGithub(NORTHWIND, { org: 'northwind-robotics' }, deps);
  assert.deepEqual([linked.confirmed, /links to this organisation and it carries the company’s name/.test(linked.note)], [true, true]);
  // The page read again after the lookups says the same: a candidate that was looked up and not confirmed
  // is still a candidate, however often the page that links it is read.
  const again = await signals.readSource(NORTHWIND, OPEN_SOURCE, deps);
  assert.deepEqual([again.githubOrganisations, again.githubCandidates], [['northwind-robotics'], ['priyaraman', 'gridkit', 'robot-samples']]);

  // An account that carries the company's name and that nothing links is a namesake until a page of the
  // company's own site links it. Neither half is enough alone, and the order they arrive in does not matter.
  const namesake = await signals.readGithub(NORTHWIND, { org: 'northwind-hq' }, deps);
  assert.deepEqual([namesake.confirmed, /It carries the company’s name, so reading a page on northwind\.example\.com that links to it/.test(namesake.note)], [false, true]);
  assert.deepEqual((await corroborationStanding(NORTHWIND)).githubOrganisations, ['northwind-labs', 'northwind-robotics']);
  const about = await signals.readSource(NORTHWIND, ABOUT, deps);
  assert.deepEqual([about.githubOrganisations, 'githubCandidates' in about], [['northwind-hq'], false]);

  // What the research is shown: every account the record holds, and whether it stands.
  const account = await readAccount(NORTHWIND);
  assert.deepEqual(signals.signalsReadback(account).githubOrganisations, [
    { name: 'gridkit', confirmed: false },
    { name: 'robot-samples', confirmed: false },
    { name: 'northwind-labs', confirmed: true },
    { name: 'northwind-robotics', confirmed: true },
    { name: 'northwind-hq', confirmed: true },
  ]);
  assert.deepEqual(orgs.ownedOrgs(account).map((org) => org.name), ['northwind-labs', 'northwind-robotics', 'northwind-hq']);
});

// ---------------------------------------------------------------- A record saved before the rule
const ZED = 'zed.dev';
const LEGACY = [
  { name: 'identicons', confirmed: 'site', checkedAt: AT },
  { name: 'localcc', confirmed: 'site', checkedAt: AT },
  { name: 'zed-industries', website: 'https://zed.dev', confirmed: 'profile', checkedAt: AT },
];
// A stand-in person, published to the buying group, with a stand-in GitHub account among the organisation's members.
const MIRA = { key: 'mira-stone', name: 'Mira Stone', firstName: 'Mira', lastName: 'Stone', title: 'Staff Engineer', linkedinUrl: 'https://www.linkedin.com/in/mira-stone', source: 'test', foundBy: [], evidence: { role: [], company: [], identity: [] }, observedAt: AT, publishedAt: AT, email: { status: 'pending' }, phone: { status: 'pending' } };

test('a record saved before the rule is kept as it was saved and read by it: the two accounts a page only linked stand for nothing, and the organisation its own profile confirms still does', async () => {
  await seed(ZED, 'Zed', (account) => {
    account.people = { [MIRA.key]: structuredClone(MIRA) };
    account.signals = { status: 'available', runId: account.run.id, startedAt: account.run.startedAt, findings: [], tools: [], orgs: structuredClone(LEGACY) };
  });
  let account = await readAccount(ZED);
  // Read from the record with nothing asked: the two linked accounts are candidates again, and the
  // organisation is the one account that stands.
  assert.deepEqual(signals.signalsReadback(account).githubOrganisations, [{ name: 'identicons', confirmed: false }, { name: 'localcc', confirmed: false }, { name: 'zed-industries', confirmed: true }]);
  assert.deepEqual(orgs.ownedOrgs(account).map((org) => org.name), ['zed-industries']);
  // It stands on its profile. Saved on a link alone it would not, since its name is more than the
  // company's: it would wait for read_github to find the domain on its profile.
  assert.equal(orgs.orgStanding({ name: 'zed-industries', confirmed: 'site' }, orgs.companyOf(account)), undefined);

  // The check of a person's X handle lists the members of that organisation and of no other. Before, it
  // took the first two confirmed accounts the record held, which were the two that were never the company's.
  assert.deepEqual((await corroborationStanding(ZED)).githubOrganisations, ['zed-industries']);
  Object.assign(github, {
    '/orgs/zed-industries/public_members': [{ login: 'mira-stone', type: 'User' }],
    '/users/mira-stone': { login: 'mira-stone', type: 'User', name: 'Mira Stone', twitter_username: 'mira_builds', blog: '' },
  });
  asked.length = 0;
  const checked = await corroborateXCandidate({ person: { key: MIRA.key, name: MIRA.name, linkedinUrl: MIRA.linkedinUrl }, company: { domain: ZED, name: 'Zed' }, handle: 'mira_builds', profileUrl: 'https://x.com/mira_builds', hints: [] }, deps);
  assert.equal(checked.verified, true);
  assert.match(checked.anchor.shown, /a public member of github\.com\/zed-industries\)/);
  assert.deepEqual(asked, ['/orgs/zed-industries/public_members', '/users/mira-stone']);

  // A file is the company's own in the organisation's repository, and in neither of the other two.
  web.set(raw('zed-industries', 'a-stand-in'), '# Agent instructions\n\nA stand-in for a set-up file in the organisation’s own repository.');
  const published = await signals.publishTool(
    ZED,
    tool([
      file('zed-industries', 'a-stand-in', 'A stand-in for a set-up file in the organisation’s own repository.'),
      file('localcc', 'a-stand-in', 'A stand-in for a file in a contributor’s own repository.'),
      file('identicons', 'a-stand-in', 'A stand-in for a file under a path that is no account.'),
    ]),
    deps,
  );
  assert.deepEqual([published.published, published.sources, refusedOwners(published)], [true, 1, ['identicons', 'localcc']]);

  // None of that rewrote what was saved.
  assert.deepEqual((await readAccount(ZED)).signals.orgs, LEGACY);

  // A page of the company's site read in a later run links the same things. The contributor is handed
  // back as a candidate, the picture path is nobody's, and nothing is added to or changed in the record.
  web.set('https://zed.dev/blog/a-stand-in-post', 'A stand-in page. Thanks to [a contributor](https://github.com/localcc). ![](https://github.com/identicons/localcc.png) The editor is on [GitHub](https://github.com/zed-industries/zed).');
  const page = await signals.readSource(ZED, 'https://zed.dev/blog/a-stand-in-post', deps);
  assert.deepEqual([page.githubOrganisations, page.githubCandidates], [['zed-industries'], ['localcc']]);
  assert.deepEqual((await readAccount(ZED)).signals.orgs, LEGACY);

  // Looked up, the contributor's account is no organisation, and the organisation's profile says what it said.
  github['/orgs/zed-industries'] = { login: 'zed-industries', name: 'Zed Industries', blog: 'https://zed.dev' };
  const contributor = await signals.readGithub(ZED, { org: 'localcc' }, deps);
  assert.deepEqual([contributor.read, contributor.error], [false, 'GitHub has no organisation named “localcc”.']);
  const organisation = await signals.readGithub(ZED, { org: 'zed-industries' }, deps);
  assert.deepEqual([organisation.confirmed, /profile lists zed\.dev as its website/.test(organisation.note)], [true, true]);
  account = await readAccount(ZED);
  assert.deepEqual(account.signals.orgs.map((org) => [org.name, org.confirmed]), [['identicons', 'site'], ['localcc', 'site'], ['zed-industries', 'profile']]);
});

test('both readers go through the one rule, and the research is told that a link is a candidate', () => {
  const [library, identity] = [text('../lib/signals.ts'), text('../lib/x-identity.ts')];
  for (const source of [library, identity]) {
    assert.match(source, /import \{[^}]*\bownedOrgs\b[^}]*\} from '\.\/github-orgs\.ts';/);
    // Neither reads the saved word by itself as ownership.
    assert.doesNotMatch(source, /Boolean\(org\.confirmed\)|filter\(\(org\) => org\.confirmed\b/);
  }
  // The rule knows no company: the fixture above is in the tests alone.
  assert.doesNotMatch(text('../lib/github-orgs.ts'), /\bZed\b|zed\.dev|zed-industries|localcc/i);
  assert.match(signalTools.read_source.description, /Any other is a candidate \(`githubCandidates`\)/);
  assert.match(signalTools.read_github.description, /or it carries the company’s name and a page on the company’s site links to it\. A link alone confirms nothing\./);
  for (const guide of [text('../agent/subagents/signals/instructions.md'), text('../agent/subagents/signals/subagents/scout/instructions.md')]) assert.match(guide, /A link alone confirms nothing/);
});
