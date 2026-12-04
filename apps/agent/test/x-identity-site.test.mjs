// The whole of one chain the check of a suggested X profile can rest on (lib/x-identity.ts), with the
// person's own homepage stating the account in its metadata (lib/x-site-meta.ts):
//
//   the company's own team page   links a GitHub account under the person's name
//   that GitHub profile           states no X account, and links one site
//   that site's homepage          is titled with the person's name and gives one X account as the site's own
//
// Nothing here reaches GitHub, the web, Deepline or X: GitHub's API, both readers and X's answer are
// stand-ins, and the Deepline CLI is the stub script. The company, its people, their accounts and every
// address are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'RESEARCH_MODEL', 'DEEPLINE_STUB_FAIL', 'THE_ORG_API_KEY', 'XAI_API_KEY', 'GITHUB_TOKEN', 'RESEARCH_MAX_SOURCE_READS', 'RESEARCH_MAX_GITHUB_READS']) delete process.env[name];
Object.assign(process.env, { ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'x-identity-site-test-')), 'accounts'), DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'), ORG_CHART_SOURCE: 'off' });

const { newRun, readAccount, updateAccount } = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const { verifyPageHandles, xState } = await import('../lib/x-signals.ts');
const { corroborateXCandidate, identityLimits } = await import('../lib/x-identity.ts');

// GitHub's API: a profile with an empty X field and one site.
const users = {
  edsger: { name: 'Edsger Dijkstra', twitter_username: null, blog: 'https://edsger.example.dev' },
  bliskov: { name: 'Barbara Liskov', twitter_username: null, blog: 'barbara.example.dev' },
  gracehopper: { name: 'Grace Hopper', twitter_username: null, blog: 'https://grace.example.dev' },
};
const calls = [];
const http = async (address) => {
  const url = new URL(address);
  assert.equal(url.host, 'api.github.com', 'no other host is asked directly');
  calls.push(url.pathname);
  const [, kind, name] = url.pathname.split('/');
  return kind === 'users' && users[name] ? Response.json({ login: name, type: 'User', email: name + '.private@mail.example', ...users[name] }) : new Response('{}', { status: 404 });
};
// The two readers a tool hands in: a page as markdown, and a page as it was served.
const domain = 'chain.example.com';
const team = `https://${domain}/team`;
const block = (name, title, link) => `### ${name}\n\n${title}\n\n${link}\n\n`;
const pages = new Map([
  [
    team,
    '# Team\n\n' +
      block('Ada Lovelace', 'Chief Technology Officer', '[X](https://x.com/ada_builds)') +
      block('Edsger Dijkstra', 'Staff Software Engineer', '[GitHub](https://github.com/edsger)') +
      block('Barbara Liskov', 'Staff Software Engineer', '[GitHub](https://github.com/bliskov)') +
      block('Grace Hopper', 'VP of Engineering', '[GitHub](https://github.com/gracehopper)') +
      '## Offices\n\nLondon\n',
  ],
  // Barbara's site, as markdown: her notes, and no link to any X account.
  ['https://barbara.example.dev/', '# Notes\n\nOn build systems and release engineering.\n'],
]);
const served = new Map([
  ['https://edsger.example.dev/', '<!doctype html><html><head><meta charset="utf-8"><title>Edsger Dijkstra</title><meta name="twitter:card" content="summary"><meta name="twitter:site" content="@edsgerwd"></head><body><h1>Notes</h1></body></html>'],
  ['https://barbara.example.dev/', '<!doctype html><html><head><meta charset="utf-8"><title>Notes</title></head><body><h1>Notes</h1></body></html>'],
]);
const reads = [];
const htmlReads = [];
const read = async (url) => {
  reads.push(url);
  if (!pages.has(url)) throw new Error('The page returned 404.');
  return { content: pages.get(url), url };
};
const readHtml = async (url) => {
  htmlReads.push(url);
  if (!served.has(url)) throw new Error('The page returned 404.');
  return { content: served.get(url), url, truncated: false, contentType: 'text/html; charset=utf-8' };
};
// What X returns for the one account whose bio is compared: it links her site and the company's.
const xProfile = async (handle) => ({ handle, bio: 'Notes on build systems.', links: ['https://barbara.example.dev', `https://${domain}`] });
const deps = { read, readHtml, http, xProfile };

const NAMES = { 'ada-lovelace': 'Ada Lovelace', 'grace-hopper': 'Grace Hopper', 'barbara-liskov': 'Barbara Liskov', 'edsger-dijkstra': 'Edsger Dijkstra' };
const check = (key, handle) => corroborateXCandidate({ person: { key, name: NAMES[key], linkedinUrl: 'https://www.linkedin.com/in/' + key }, company: { domain, name: 'Example Systems' }, handle, profileUrl: 'https://x.com/' + handle, hints: [] }, deps);

test('a handle the lookup suggested is theirs when their own homepage states it, at the end of a chain the company’s page begins', async () => {
  assert.equal((await research.admitRun(domain, (kind) => newRun(kind, 'agent', 'test model'), 900_000)).admitted, true);
  await research.resolveAccount(domain);
  await research.findPeople(domain, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  await research.findPeople(domain, { question: 'Who are the engineers?', roles: ['Staff Software Engineer'] });
  await research.findPeople(domain, { question: 'Who runs developer productivity?', roles: ['Head of Developer Productivity'] });
  for (const key of Object.keys(NAMES)) await research.publishPerson(domain, { key, relevance: 'Returned by a role search for engineering.' });

  // The company's own team page puts a GitHub account under each of three names, and that is kept.
  assert.equal((await verifyPageHandles(domain, team, { read, http })).read, true);
  assert.deepEqual((xState(await readAccount(domain)).github ?? []).map((link) => [link.login, link.person]), [['edsger', 'Edsger Dijkstra'], ['bliskov', 'Barbara Liskov'], ['gracehopper', 'Grace Hopper']]);

  // Edsger's profile states no X account and links his site. The homepage is titled with his name and
  // gives one X account as the site's own, so that handle is his, on the homepage's word. The site is
  // read once, as it was served, and not a second time for its links. No member list is asked for.
  assert.deepEqual(await check('edsger-dijkstra', 'EdsgerWD'), {
    verified: true,
    anchor: {
      kind: 'personal site',
      url: 'https://edsger.example.dev/',
      shown:
        'Edsger Dijkstra (github.com/edsger, which chain.example.com/team links under their name) links edsger.example.dev on GitHub. ' +
        'The homepage of edsger.example.dev gives its title as “Edsger Dijkstra”, and its metadata (twitter:site) states x.com/edsgerwd and no other X account.',
    },
  });
  assert.deepEqual([calls, reads, htmlReads], [['/users/edsger'], [team], ['https://edsger.example.dev/']]);
  // Another handle suggested for him is refused by the same homepage, with nothing asked again.
  assert.deepEqual(await check('edsger-dijkstra', 'edsger_d'), { verified: false, reason: 'Their GitHub profile states no X account, and the site it links does not tie this one to them.' });
  assert.deepEqual([calls, reads, htmlReads], [['/users/edsger'], [team], ['https://edsger.example.dev/']]);

  // Barbara's homepage states no account in its metadata, which says nothing about the handle. The check
  // goes on as it did before: the page is read for its links, which tie nothing, and then the X
  // account's own bio is held to the site her profile gives and to the company.
  const barbara = await check('barbara-liskov', 'b_liskov');
  assert.deepEqual([barbara.verified, barbara.anchor?.kind, barbara.anchor?.url], [true, 'professional bio', 'https://github.com/bliskov']);
  assert.deepEqual([calls, reads, htmlReads], [['/users/edsger', '/users/bliskov'], [team, 'https://barbara.example.dev/'], ['https://edsger.example.dev/', 'https://barbara.example.dev/']]);

  // Every read counted: on this check's page allowance (the team page, two homepages and one page of
  // words), on the run's, and the two homepages on their own.
  let lookups = (await readAccount(domain)).run.lookups;
  assert.deepEqual([lookups.xIdentityPages, lookups.xSiteMetaReads, lookups.sourceReads, lookups.xIdentityProfiles, lookups.xIdentityReads], [4, 2, 4, 1, 2]);

  // With this check's page allowance used, no homepage is asked for, and the check is left to be made again.
  await updateAccount(domain, (a) => {
    a.run.lookups.xIdentityPages = identityLimits.pageReads;
  });
  assert.deepEqual(await check('grace-hopper', 'grace_h'), { verified: false, transient: true, reason: `This run has already read ${identityLimits.pageReads} pages for this check.` });
  lookups = (await readAccount(domain)).run.lookups;
  assert.deepEqual([htmlReads.length, reads.length, lookups.xIdentityPages, lookups.xSiteMetaReads, lookups.sourceReads], [2, 2, identityLimits.pageReads, 2, 4]);

  // Nothing that was read is on the record: no handle, no account, nothing personal.
  const kept = JSON.stringify(await readAccount(domain));
  for (const never of ['edsgerwd', 'edsger_d', 'b_liskov', 'grace_h', 'mail.example']) assert.equal(kept.toLowerCase().includes(never), false, never + ' was kept');
});
