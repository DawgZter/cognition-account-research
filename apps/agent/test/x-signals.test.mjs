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
const { PAGE_COPY, verifyPageHandles, xLimits, xState } = await import('../lib/x-signals.ts');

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

test('the copy is one fixed provider action, asked the way that was verified to keep the links', () => {
  assert.deepEqual([PAGE_COPY.action, PAGE_COPY.timeoutSeconds, xLimits.pageCopies], ['contextdev_get_web_scrape_markdown', 60, 2]);
  const library = readFileSync(fileURLToPath(new URL('../lib/x-signals.ts', import.meta.url)), 'utf8');
  // No credit cap is passed: the CLI refuses one on an atomic action.
  assert.ok(library.includes("runPlay(PAGE_COPY.action, { url, includeLinks: true, useMainContentOnly: false, sourcePreference: ['html-conversion'] }, ['markdown'], { signal, timeoutSeconds: PAGE_COPY.timeoutSeconds })"));
  assert.doesNotMatch(library, /maxCredits/);
});
