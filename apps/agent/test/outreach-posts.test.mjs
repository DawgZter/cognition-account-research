// The posts a recommendation links: what its person wrote that explains why they are the one to ask, or
// where the question comes from. Nothing here reaches X or any provider. X's embed service is a stand-in
// that returns a post by its id under whoever wrote it, a search of X is what its tool hands on, pages are
// a map of text, and the companies, their people and every post are invented.
//
// A person's post is on the account page only as a source of a finding or of a tool, and no post is
// published by itself. So a post is linked from what the record already holds as that person's own words:
// a source of a finding or a tool, a post a search of X returned under a handle verified for them, or a
// post an earlier run kept. The first account here never kept one.
//
//   held in code   a post is linked only for its own author, from the record's verified copy, and is saved
//                  whole with the recommendation: address, day, words and author. Anybody else's post, an
//                  address the record does not hold, and one on a handle that is a candidate, another
//                  person's or unknown are refused, and then nothing is recorded. The first recommendation
//                  and each of the others link posts the same way, and one of the others may rest on a
//                  recent post in place of a finding. A re-evaluation records them from the saved record,
//                  and keeps the same person's links when it says nothing of posts. A saved link is read by
//                  one rule on every later day: while it does not stand as that person's, the whole
//                  recommendation is withheld, and it is read again as saved when it does. A post a fresh
//                  check of X refuses takes the recommendation that links it down. Only a search of X's own
//                  receipt counts as one, never another provider's. The set of posts linked is part of
//                  the key a draft is matched by, whatever order they were linked in, and a
//                  recommendation that links none keeps the key it had
//   the caller's   whether a post explains a recommendation, and what the note says about it
//
// No test here can show that a model links the right post. That takes a research run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'RESEARCH_MODEL', 'GITHUB_TOKEN', 'XAI_API_KEY', 'RESEARCH_MAX_SOURCE_READS', 'RESEARCH_MAX_GITHUB_READS', 'PROSE_API_KEY', 'PROSE_API_URL', 'PROSE_MODEL']) delete process.env[name];
process.env.ACCOUNT_STORE_DIR = join(mkdtempSync(join(tmpdir(), 'outreach-posts-')), 'accounts');

const { newRun, readAccount, updateAccount } = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const signals = await import('../lib/signals.ts');
const { signalTools, outreachOptionsTool } = await import('../lib/signal-tools.ts');
const { outreachBrief } = await import('../lib/outreach.ts');
const { report } = await import('../lib/slack-report.ts');
const rule = await import('../lib/x-authorship.ts');
const { X_POST_SOURCE } = await import('../lib/x-signals.ts');

// ---------------------------------------------------------------- An invented buying group
const AT = new Date(Date.now() - 2 * 864e5).toISOString();
const NORA = { name: 'Nora Lindqvist', key: 'nora-lindqvist' };
const IRIS = { name: 'Iris Vale', key: 'iris-vale' };
const THEO = { name: 'Theo Marsh', key: 'theo-marsh' };
const LENA = { name: 'Lena Ortiz', key: 'lena-ortiz' };
const person = ({ key, name }, title) => ({ key, name, firstName: name.split(' ')[0], lastName: name.split(' ').slice(1).join(' '), title, linkedinUrl: 'https://www.linkedin.com/in/' + key, source: 'test', foundBy: [], evidence: { role: [], company: [], identity: [] }, observedAt: AT, publishedAt: AT, email: { status: 'skipped' }, phone: { status: 'skipped' } });
// All four are published. The company's team page ties @noral to Nora and @irisv to Iris. @theom is held
// for Theo only because a provider's profile states it: a candidate. Nothing is held for Lena.
const tie = (site, who, handle) => ({ kind: 'page', url: `https://${site}/team`, tie: 'card', shown: `### ${who.name} [X](https://x.com/${handle})` });
const CANDIDATE = (who) => ({ kind: 'profile', provider: 'A provider', person: who.key });
const admit = async (site) => assert.equal((await research.admitRun(site, (kind) => newRun(kind, 'agent', 'test model'), 900_000)).admitted, true);
const open = async (site) => {
  await admit(site);
  await updateAccount(site, (account) => {
    account.identity = { status: 'resolved', source: 'test', name: 'Harbor Systems' };
    account.people = Object.fromEntries([person(NORA, 'VP of Engineering'), person(IRIS, 'Staff Engineer'), person(THEO, 'Head of Platform'), person(LENA, 'Director of Developer Experience')].map((entry) => [entry.key, entry]));
    const held = (record) => ({ ...record, verifiedAt: AT, runId: account.run.id });
    account.x = {
      handles: [
        held({ handle: 'noral', owner: 'person', person: NORA.name, evidence: tie(site, NORA, 'noral') }),
        held({ handle: 'irisv', owner: 'person', person: IRIS.name, evidence: tie(site, IRIS, 'irisv') }),
        held({ handle: 'theom', owner: 'person', person: THEO.name, evidence: CANDIDATE(THEO) }),
      ],
      searches: [],
    };
  });
};
const setTie = (site, handle, evidence) => updateAccount(site, (account) => void (account.x.handles.find((record) => record.handle === handle).evidence = evidence));

// ---------------------------------------------------------------- X and the company's pages, as stand-ins
// Every post is written some days before the tests run, at noon, so that none is ever in the future.
const DAY = 864e5;
const noon = (daysAgo) => new Date(Math.floor(Date.now() / DAY) * DAY - daysAgo * DAY + DAY / 2);
const dayOf = (daysAgo) => noon(daysAgo).toISOString().slice(0, 10);
const posts = new Map();
// `addressedAs` is the handle the address is written with, where that is not the account X shows it on.
const post = (handle, name, daysAgo, text, addressedAs = handle) => {
  // The low bits of an id are a sequence number, so two posts written at the same moment still differ.
  const id = (((BigInt(noon(daysAgo).getTime()) - 1288834974657n) << 22n) + BigInt(posts.size)).toString();
  posts.set(id, { handle, name, daysAgo, text });
  return { id, url: `https://x.com/${addressedAs}/status/${id}`, canonical: `x.com/${addressedAs}/status/${id}`, date: dayOf(daysAgo), text };
};
const STALLED = post('noral', 'nora l', 16, 'Spent the afternoon working out how we would tell that a long migration job has stalled before the queue backs up behind it.');
const TRACES = post('noral', 'nora l', 39, 'We now write every rollout trace to the warehouse, so anyone on the team can query what a deploy actually did.');
const FRESH = post('noral', 'nora l', 2, 'Trying a rule this week that a migration job has to report progress every ten minutes or it gets paged.');
const UNSEEN = post('noral', 'nora l', 5, 'Reading through the scheduler rewrite proposals tonight before the design review on Thursday.');
const IRISES = post('irisv', 'iris', 4, 'Pairing on the artifact cache all week, and most of the slow builds turned out to be one misconfigured bucket.');
const OLDER = post('irisv', 'iris', 120, 'Wrote up how we sized the build workers after the spring backlog, for anyone doing the same.');
const THEOS = post('theom', 'theo m', 6, 'I have been cutting the release branch by hand for a month and it is the dullest part of my week.');
const FAN = post('nora_fan', 'Nora Lindqvist', 3, 'Our whole engineering group has stopped reviewing package updates by hand as of this month.');
// A post on her own handle that only another provider's index returned, and no search of X did.
const INDEXED = post('noral', 'nora l', 11, 'Finally retired the last cron box this morning, and the runbook for it went in the bin with it.');
const SWAPPED = post('irisv', 'iris', 7, 'The cache change is out to every build pool now and the nightly run finished an hour early.');
// Two posts whose addresses name a verified handle and which X shows on another account.
const BORROWED = post('nora_updates', 'Nora Lindqvist', 8, 'We have handed the whole package review rota over to a script and nobody misses it.', 'noral');
const LIFTED = post('iris_notes', 'Iris Vale', 9, 'Every build pool is on the new cache and I have stopped watching the nightly run.', 'irisv');

const stated = (daysAgo) => noon(daysAgo).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const http = async (address) => {
  const url = new URL(address);
  assert.equal(url.host, 'publish.twitter.com', 'no other host is asked directly');
  const id = new URL(url.searchParams.get('url')).pathname.split('/').at(-1);
  const found = posts.get(id);
  if (!found) return new Response('{}', { status: 404 });
  return Response.json({
    author_name: found.name,
    author_url: 'https://twitter.com/' + found.handle,
    html: `<blockquote class="twitter-tweet"><p lang="en" dir="ltr">${found.text}</p>&mdash; ${found.name} (@${found.handle}) <a href="https://twitter.com/${found.handle}/status/${id}?ref_src=twsrc%5Etfw">${stated(found.daysAgo)}</a></blockquote>`,
  });
};
const web = new Map();
const deps = {
  read: async (url) => {
    if (!web.has(url)) throw new Error('The page returned 404.');
    return { content: web.get(url), url };
  },
  http,
};

// ---------------------------------------------------------------- The tools, as the agent calls them
// Every input is parsed by the tool's own schema and handed to the library, which is all a tool file does.
const call = (tool, run) => async (domain, input) => {
  const { domain: site, ...rest } = tool.inputSchema.parse({ domain, ...input });
  return run(site, rest);
};
const finding = call(signalTools.publish_finding, (site, input) => signals.publishFinding(site, input, deps));
const recommend = call(signalTools.recommend_outreach, (site, input) => signals.recommendOutreach(site, input));
// The same call from a turn that carries the id of the run or the re-evaluation it was started for, as
// the tool file reads it from the session's channel (agent/tools/recommend_outreach.ts).
const recommendAs = (turnFor) => call(signalTools.recommend_outreach, (site, input) => signals.recommendOutreach(site, input, undefined, { turnFor }));
const others = call(outreachOptionsTool, (site, input) => signals.recommendOutreachOptions(site, input));
// And the others from such a turn, which its tool file reads the same id for (agent/tools/recommend_outreach_options.ts).
const othersAs = (turnFor) => call(outreachOptionsTool, (site, input) => signals.recommendOutreachOptions(site, input, undefined, { turnFor }));
// What a search of X hands on is kept on the run exactly as its tool keeps it (search_x_posts.ts): each
// post under the address X returned it for, with its words, its day and the person it was read as, under
// the provider's name that tool gives. Another provider's result is kept the same way under its own.
const returnedBy = (provider) => (site, ...returned) => signals.keepReceipts(site, provider, { sources: returned.map(([entry, who]) => ({ kind: 'post', url: entry.url, date: entry.date, text: entry.text, author: { name: who.name } })) });
const searched = returnedBy(X_POST_SOURCE);
const saved = (entry, who) => ({ url: entry.url, canonical: entry.canonical, date: entry.date, passage: entry.text, author: { name: who.name, key: who.key } });
const read = (entry, who) => ({ url: entry.url, date: entry.date, passage: entry.text, author: who.name });
const NOT_THEIRS = (who) => new RegExp(`Not posts the record holds as ${who.name}’s own words: `);
const urlsOf = (list) => (list ?? []).map((entry) => entry.url);

const H = 'harbor.example.com';
const BACKLOG = `https://${H}/engineering/review-backlog`;
const backlogWords = 'Our package review backlog doubled this quarter, and two engineers still clear it by hand.';
web.set(BACKLOG, `# The package review backlog\n\n${backlogWords}`);
const note = {
  nora: 'Nora runs the engineering group whose package review backlog doubled, and wrote about telling when a long migration job has stalled. Ask how her team finds out today that a job has stopped making progress.',
  again: 'Nora owns the group that clears the package review backlog by hand, and wrote about spotting a stalled migration job. Ask what the team would hand off first.',
  iris: 'Iris wrote that most of the slow builds came from one misconfigured bucket in the artifact cache. Ask what else she found while pairing on it.',
  irisFirst: 'Iris traced the slow builds to one misconfigured bucket herself. Ask which part of the build she would look at next.',
  lena: 'Lena runs developer experience for the group whose review backlog doubled. Ask what she would take off the two engineers first.',
};
// Filled in by the first test and read by the ones after it.
const id = {};

test('the first recommendation links its person’s own posts from what the record already holds, on an account that never kept a post', async () => {
  await open(H);
  // What the research left: a finding from the company's page, a finding that cites one of Nora's posts
  // as a source, and what the run's search of X returned. Nothing was published for anybody's posts.
  id.backlog = (
    await finding(H, {
      title: 'The package review backlog doubled this quarter',
      summary: 'The engineering pages say the package review backlog doubled this quarter and that two engineers still clear it by hand.',
      kind: 'Workload',
      strength: 'moderate',
      state: 'open',
      usefulDays: 30,
      team: 'Engineering',
      forRep: { changes: ['what'], whose: 'The engineering group that clears the backlog', action: 'Ask what clearing the review backlog by hand is holding up.' },
      sources: [{ url: BACKLOG, date: dayOf(6), passage: backlogWords, relation: 'company_engineering', supports: 'The engineering pages say the review backlog doubled.' }],
    })
  ).id;
  id.rollouts = (
    await finding(H, {
      title: 'Every rollout trace is written to the warehouse',
      summary: 'A post says the engineering group writes every rollout trace to the warehouse so that anyone can query what a deploy did.',
      kind: 'Engineering work',
      strength: 'weak',
      state: 'open',
      usefulDays: 60,
      team: 'Engineering',
      forRep: { changes: ['what'], whose: 'The engineering group', action: 'Ask what the team looks for in a rollout trace.' },
      sources: [{ url: TRACES.url, date: TRACES.date, passage: TRACES.text, relation: 'employee_statement', supports: 'Nora Lindqvist says her team writes every rollout trace to the warehouse.' }],
    })
  ).id;
  await searched(H, [STALLED, NORA], [TRACES, NORA], [IRISES, IRIS], [OLDER, IRIS], [THEOS, THEO], [FAN, NORA], [SWAPPED, NORA]);
  // And one result that is not the search of X's: another provider's index, for a post on her own handle
  // and under her own name.
  await returnedBy('Crustdata, through Deepline')(H, [INDEXED, NORA]);
  let account = await readAccount(H);
  assert.deepEqual([account.signals.posts, account.signals.receipts.length, account.signals.receipts.filter((receipt) => receipt.provider !== 'X').map((receipt) => receipt.url)], [undefined, 8, [INDEXED.url]]);
  assert.deepEqual([signals.X_POST_SOURCE, X_POST_SOURCE], ['X', 'X']);

  // ------------------------------------------------ What review_account offers to choose from
  // Each published person's own posts, the latest first, by where the record holds each: a post the
  // finding cites is listed once, from there. Theo's is on a candidate handle, the fan account is
  // nobody's, and a post saved under one person's name on another person's handle is neither's. The one
  // another provider returned is not X's word for whose post it is, so it is not among hers.
  const review = await research.reviewAccount(H);
  assert.deepEqual(
    review.ownPosts.people.map((entry) => [entry.person, entry.name, entry.posts.map((held) => [held.url, held.from, held.date, held.passage])]),
    [
      [NORA.key, NORA.name, [[STALLED.url, 'search', STALLED.date, STALLED.text], [TRACES.url, 'finding', TRACES.date, TRACES.text]]],
      [IRIS.key, IRIS.name, [[IRISES.url, 'search', IRISES.date, IRISES.text], [OLDER.url, 'search', OLDER.date, OLDER.text]]],
    ],
  );
  assert.match(review.ownPosts.note, /for the person who wrote it and nobody else/);
  assert.deepEqual([review.signals.keptPosts, signals.ownPosts(account, THEO.key), signals.ownPosts(account, LENA.key), signals.ownPosts(account, 'nobody-here')], [undefined, [], [], []]);

  // ------------------------------------------------ With no post, a recommendation is what it always was
  const plain = await recommend(H, { person: NORA.key, message: note.nora, findings: [id.backlog] });
  assert.deepEqual(plain, { recorded: true, person: NORA.key, findings: [id.backlog], leads: id.backlog });
  account = await readAccount(H);
  assert.deepEqual(['posts' in account.outreach, 'posts' in signals.standingOutreach(account)], [false, false]);
  const version = signals.standingOutreach(account).version;

  // ------------------------------------------------ Her posts are linked, each saved whole
  // One address is given the way a share link writes it. It is the same post, linked once.
  const shared = `https://twitter.com/noral/status/${STALLED.id}?s=20`;
  const linked = await recommend(H, { person: NORA.key, message: note.nora, findings: [id.backlog], posts: [STALLED.url, shared, TRACES.url] });
  assert.deepEqual(linked, { recorded: true, person: NORA.key, findings: [id.backlog], leads: id.backlog, posts: [STALLED.url, TRACES.url] });
  account = await readAccount(H);
  assert.deepEqual(account.outreach.posts, [saved(STALLED, NORA), saved(TRACES, NORA)]);
  // What every reader is handed: the account agent on a later turn, the Slack card, and the drafting
  // brief, which carries the selected person's linked posts as the note's own supporting sources.
  const after = await research.reviewAccount(H);
  assert.deepEqual([after.outreach.posts, after.outreach.message, after.outreach.recordedInThisRun], [[read(STALLED, NORA), read(TRACES, NORA)], note.nora, true]);
  const card = JSON.stringify(report(account).blocks);
  assert.ok(card.includes(`<${STALLED.url}|X · `) && card.includes(`<${TRACES.url}|X · `) && !card.includes(IRISES.url), card);
  const brief = await outreachBrief(H, NORA.key);
  assert.deepEqual([brief.ready, brief.recommended.message, brief.recommended.posts], [true, note.nora, [read(STALLED, NORA), read(TRACES, NORA)]]);

  // ------------------------------------------------ The posts are part of what a draft is matched by
  // A draft is written from the linked posts too, so they are in the key the page and the agent match a
  // draft by: the five entries it always had, and then the posts' compared addresses, sorted. The note
  // with no post has the key it always had, so a draft pinned to that version is not this one's.
  const plainKey = JSON.stringify([NORA.key, note.nora, [id.backlog], '', '']);
  const linkedKey = JSON.stringify([NORA.key, note.nora, [id.backlog], '', '', [STALLED.canonical, TRACES.canonical].sort()]);
  const keyOf = (given) => signals.recommendationKey({ ...account.outreach, posts: given });
  assert.deepEqual([signals.recommendationKey(account.outreach), keyOf(undefined), keyOf([])], [linkedKey, plainKey, plainKey]);
  const linkedVersion = signals.standingOutreach(account).version;
  assert.deepEqual([linkedVersion === version, linkedVersion, brief.recommended.version], [false, signals.recommendationVersion(linkedKey), linkedVersion]);
  assert.deepEqual([(await outreachBrief(H, NORA.key, Date.now(), version)).ready, (await outreachBrief(H, NORA.key, Date.now(), linkedVersion)).ready], [false, true]);
  // The order they were linked in changes nothing, and a different set is a different recommendation.
  assert.deepEqual([keyOf([...account.outreach.posts].reverse()), keyOf(account.outreach.posts.slice(0, 1)) === linkedKey, keyOf(account.outreach.posts.slice(1)) === linkedKey], [linkedKey, false, false]);
  await recommend(H, { person: NORA.key, message: note.nora, findings: [id.backlog], posts: [TRACES.url, STALLED.url] });
  assert.deepEqual([urlsOf((await readAccount(H)).outreach.posts), signals.standingOutreach(await readAccount(H)).version], [[TRACES.url, STALLED.url], linkedVersion]);
  await recommend(H, { person: NORA.key, message: note.nora, findings: [id.backlog], posts: [STALLED.url] });
  assert.notEqual(signals.standingOutreach(await readAccount(H)).version, linkedVersion);
  await recommend(H, { person: NORA.key, message: note.nora, findings: [id.backlog], posts: [STALLED.url, TRACES.url] });
  account = await readAccount(H);
  assert.equal(signals.standingOutreach(account).version, linkedVersion);

  // ------------------------------------------------ What is refused, with nothing recorded
  const before = JSON.stringify(account.outreach);
  const with_ = (...addresses) => recommend(H, { person: NORA.key, message: note.nora, findings: [id.backlog], posts: addresses });
  // Somebody else's post, though the record holds it and one of hers is given beside it.
  await assert.rejects(with_(STALLED.url, IRISES.url), new RegExp(NOT_THEIRS(NORA).source + IRISES.url.replaceAll('.', '\\.') + '\\. '));
  // A post of hers no search returned, a page that is no post, and no address at all.
  await assert.rejects(with_(UNSEEN.url), NOT_THEIRS(NORA));
  await assert.rejects(with_(BACKLOG), NOT_THEIRS(NORA));
  await assert.rejects(with_('not an address at all'), NOT_THEIRS(NORA));
  // An account that shows her name, and a post on a colleague's handle that was saved under her name.
  await assert.rejects(with_(FAN.url), NOT_THEIRS(NORA));
  await assert.rejects(with_(SWAPPED.url), NOT_THEIRS(NORA));
  // A post on her own handle, under her own name, that only another provider's index returned.
  await assert.rejects(with_(INDEXED.url), NOT_THEIRS(NORA));
  // Her post is not a colleague's to be recommended by, and a post on a candidate handle is nobody's.
  await assert.rejects(recommend(H, { person: IRIS.key, message: note.irisFirst, findings: [id.backlog], posts: [STALLED.url] }), NOT_THEIRS(IRIS));
  await assert.rejects(recommend(H, { person: IRIS.key, message: note.irisFirst, findings: [id.backlog], posts: [SWAPPED.url] }), NOT_THEIRS(IRIS));
  await assert.rejects(recommend(H, { person: THEO.key, message: note.lena, findings: [id.backlog], posts: [THEOS.url] }), NOT_THEIRS(THEO));
  assert.equal(JSON.stringify((await readAccount(H)).outreach), before);
  // The tool takes a few addresses and no more, and takes none as readily.
  const takes = (given) => signalTools.recommend_outreach.inputSchema.safeParse({ domain: H, person: NORA.key, message: note.nora, ...(given ? { posts: given } : {}) }).success;
  assert.deepEqual([takes(), takes([]), takes([STALLED.url, TRACES.url, UNSEEN.url]), takes([STALLED.url, TRACES.url, UNSEEN.url, IRISES.url]), takes([42]), takes(STALLED.url), signals.POSTS_LINKED], [true, true, true, false, false, false, 3]);
});

test('each of the others links its own person’s posts, and may rest on a recent post of theirs in place of a finding', async () => {
  const first = (await readAccount(H)).outreach;
  // Iris wrote about her own work this week and no finding was published from it. Her post carries the
  // recommendation for her, with no finding found for it.
  const answer = await others(H, { options: [{ person: IRIS.key, message: note.iris, posts: [IRISES.url] }] });
  assert.deepEqual([answer.recorded, answer.first, answer.options], [true, NORA.key, [{ person: IRIS.key, findings: [], posts: [IRISES.url] }]]);
  let account = await readAccount(H);
  assert.deepEqual([account.outreach, account.additionalOutreach.map((entry) => [entry.person, entry.message, entry.findings, entry.posts])], [first, [[IRIS.key, note.iris, [], [saved(IRISES, IRIS)]]]]);
  // It is read by the rules the first is: its own version, its own posts, and a brief for the person
  // selected that carries them, pinned to that version.
  const review = await research.reviewAccount(H);
  assert.deepEqual(review.additionalOutreach.map((entry) => [entry.person, entry.message, entry.posts, typeof entry.version]), [[IRIS.key, note.iris, [read(IRISES, IRIS)], 'string']]);
  const chosen = await outreachBrief(H, IRIS.key, Date.now(), review.additionalOutreach[0].version);
  assert.deepEqual([chosen.ready, chosen.contact.key, chosen.recommended.posts, chosen.noEvidence], [true, IRIS.key, [read(IRISES, IRIS)], undefined]);

  // What is refused leaves the list as it was. Neither a finding nor a post: nothing to rest on.
  const kept = JSON.stringify(account.additionalOutreach);
  const refused = (options, why) => assert.rejects(others(H, { options }), why);
  await refused([{ person: LENA.key, message: note.lena }], /the one for “lena-ortiz” was refused\. It cites no published finding a rep can raise today, and links no post this person wrote in the last three months/);
  // A post is linked only for its own author, whoever else the recommendation is for.
  await refused([{ person: LENA.key, message: note.lena, findings: [id.backlog], posts: [STALLED.url] }], new RegExp('the one for “lena-ortiz” was refused\\. ' + NOT_THEIRS(LENA).source));
  await refused([{ person: IRIS.key, message: note.iris, posts: [IRISES.url, STALLED.url] }], NOT_THEIRS(IRIS));
  await refused([{ person: THEO.key, message: note.lena, posts: [THEOS.url] }], NOT_THEIRS(THEO));
  await refused([{ person: IRIS.key, message: note.iris, posts: ['https://x.com/irisv/status/1234567890'] }], NOT_THEIRS(IRIS));
  // A post from four months ago is hers and is not what a recommendation rests on by itself today.
  await refused([{ person: IRIS.key, message: note.iris, posts: [OLDER.url] }], /It cites no published finding a rep can raise today, and links no post this person wrote in the last three months/);
  assert.equal(JSON.stringify((await readAccount(H)).additionalOutreach), kept);

  // Beside a finding that stands, the older post is linked like any other, and a recommendation that
  // rests on a finding alone is recorded as it always was.
  const two = await others(H, { options: [{ person: IRIS.key, message: note.iris, findings: [id.backlog], posts: [OLDER.url, IRISES.url] }, { person: LENA.key, message: note.lena, findings: [id.backlog] }] });
  assert.deepEqual(two.options, [{ person: IRIS.key, findings: [id.backlog], posts: [OLDER.url, IRISES.url] }, { person: LENA.key, findings: [id.backlog] }]);
  account = await readAccount(H);
  assert.deepEqual([account.outreach, account.additionalOutreach.map((entry) => 'posts' in entry)], [first, [true, false]]);
  await others(H, { options: [{ person: IRIS.key, message: note.iris, posts: [IRISES.url] }] });
});

test('a saved link is read by whose words it is today: withheld whole while it does not stand, and read again as saved when it does', async () => {
  const stored = JSON.stringify((await readAccount(H)).outreach);
  const shownTo = async () => {
    const account = await readAccount(H);
    const review = await research.reviewAccount(H);
    return { account, standing: signals.standingOutreach(account), review, brief: await outreachBrief(H, NORA.key), card: JSON.stringify(report(account).blocks) };
  };
  // The record now holds @noral for Nora only on a provider's profile. The recommendation cites a finding
  // from the company's page that still stands, and it links her posts: its note was written from them as
  // her own words, so nothing of it is handed on. The one for Iris, on her own handle, is read as before.
  await setTie(H, 'noral', CANDIDATE(NORA));
  let seen = await shownTo();
  assert.deepEqual([seen.standing.person, 'message' in seen.standing, 'version' in seen.standing, 'posts' in seen.standing, seen.standing.findings], [NORA.key, false, false, false, [id.backlog]]);
  assert.match(seen.standing.messageWithheld, /^A recommendation was saved for this account and is withheld\. It links a post on X as the recommended person’s own words/);
  assert.deepEqual([seen.review.outreach.message, typeof seen.review.outreach.messageWithheld, seen.review.additionalOutreach.map((entry) => entry.person), seen.review.ownPosts.people.map((entry) => entry.person)], [undefined, 'string', [IRIS.key], [IRIS.key]]);
  assert.deepEqual([seen.brief.recommended.message, 'posts' in seen.brief.recommended, signals.namedLead(seen.account), signals.firstContact(seen.account)], [undefined, false, undefined, undefined]);
  for (const leak of [note.nora.slice(0, 40), STALLED.url, TRACES.url]) assert.equal(seen.card.includes(leak), false, leak);
  // Her post cannot be linked while it is nobody's, and nothing was deleted or rewritten for any of it.
  await assert.rejects(recommend(H, { person: NORA.key, message: note.nora, findings: [id.backlog], posts: [STALLED.url] }), NOT_THEIRS(NORA));
  assert.equal(JSON.stringify((await readAccount(H)).outreach), stored);

  // With no record of the handle at all, nothing says whose the posts are, so the answer is the same.
  const handles = (await readAccount(H)).x.handles;
  await updateAccount(H, (account) => void (account.x.handles = handles.filter((record) => record.handle !== 'noral')));
  seen = await shownTo();
  assert.deepEqual(['message' in seen.standing, typeof seen.standing.messageWithheld, signals.ownPosts(seen.account, NORA.key)], [false, 'string', []]);
  // And when the handle is held for somebody else.
  await updateAccount(H, (account) => void (account.x.handles = handles.map((record) => (record.handle === 'noral' ? { ...record, person: LENA.name, evidence: tie(H, LENA, 'noral') } : record))));
  seen = await shownTo();
  assert.deepEqual(['message' in seen.standing, signals.ownPosts(seen.account, NORA.key), signals.ownPosts(seen.account, LENA.key)], [false, [], []]);

  // With the page's tie back, it is read again as it was saved, links and all, by every reader.
  await updateAccount(H, (account) => void (account.x.handles = handles.map((record) => (record.handle === 'noral' ? { ...record, evidence: tie(H, NORA, 'noral') } : record))));
  seen = await shownTo();
  assert.deepEqual([seen.standing.message, seen.standing.posts, seen.brief.recommended.posts, signals.namedLead(seen.account), signals.firstContact(seen.account)], [note.nora, [read(STALLED, NORA), read(TRACES, NORA)], [read(STALLED, NORA), read(TRACES, NORA)], id.backlog, { person: NORA.key, from: 'recommendation' }]);
  assert.equal(JSON.stringify(seen.account.outreach), stored);

  // The rule itself, which the page reads by too.
  const held = [{ handle: 'noral', owner: 'person', person: NORA.name, evidence: tie(H, NORA, 'noral') }];
  const people = { [NORA.key]: { name: NORA.name }, [IRIS.key]: { name: IRIS.name } };
  const stands = (canonical, author = NORA.key, records = held) => rule.linkedPostStands({ canonical, author: { key: author } }, NORA.key, records, people);
  assert.deepEqual(
    [stands('x.com/noral/status/12345'), stands('x.com/NoraL/status/12345'), stands('x.com/i/status/12345'), stands('www.linkedin.com/posts/nora-1', NORA.key, [])],
    [true, true, true, true],
  );
  assert.deepEqual(
    [stands('x.com/irisv/status/12345'), stands('x.com/noral/status/12345', IRIS.key), stands('x.com/noral/status/12345', NORA.key, []), stands('x.com/i/status/12345', NORA.key, []), stands('x.com/noral/status/12345', NORA.key, [{ ...held[0], evidence: CANDIDATE(NORA) }]), stands('')],
    [false, false, false, false, false, false],
  );
  assert.deepEqual([rule.linkedPostStands({ canonical: 'x.com/noral/status/12345' }, NORA.key, held, people), rule.linkedPostStands(null, NORA.key, held, people)], [false, false]);
  const withheld = (given) => rule.outreachPostWithheld({ person: NORA.key, posts: given }, held, people);
  const good = { canonical: 'x.com/noral/status/12345', author: { key: NORA.key } };
  assert.deepEqual([withheld(undefined), withheld([]), withheld('x.com/noral/status/12345'), withheld([good]), withheld([good, null]), withheld([good, { canonical: good.canonical }]), rule.outreachPostWithheld(undefined, held, people)], [false, false, false, false, true, true, false]);
});

test('a re-evaluation records posts from the saved record and keeps the same person’s links, and a refresh links from what its own search returned', async () => {
  await research.settleRun(H, 'completed');
  await assert.rejects(recommend(H, { person: NORA.key, message: note.again, findings: [id.backlog] }), /No research run is open for harbor\.example\.com/);
  // A re-evaluation opens no run and looks nothing up. Only its own turn records in it: the one that
  // carries the id the re-evaluation was opened under, as the request for it does. A call that carries
  // none records nothing, and the links are as they were.
  await updateAccount(H, (account) => void (account.reevaluation = { id: randomUUID(), startedAt: new Date().toISOString(), before: {} }));
  const asked = (await readAccount(H)).reevaluation.id;
  const reevaluate = recommendAs(asked);
  const kept = JSON.stringify((await readAccount(H)).outreach);
  await assert.rejects(recommend(H, { person: NORA.key, message: note.again, findings: [id.backlog], posts: [] }), /A re-evaluation of the saved record is open, and only its own turn records in it/);
  await assert.rejects(recommendAs(randomUUID())(H, { person: NORA.key, message: note.again, findings: [id.backlog], posts: [] }), /only its own turn records in it/);
  assert.equal(JSON.stringify((await readAccount(H)).outreach), kept);
  // It decides which finding leads, says nothing of posts, and the links saved for the same person stay
  // with the recommendation it records.
  const again = await reevaluate(H, { person: NORA.key, message: note.again, findings: [id.backlog], lead: { finding: id.backlog, why: 'It is the one piece of work the team says it still clears by hand.' } });
  assert.deepEqual(again, { recorded: true, person: NORA.key, findings: [id.backlog], leads: id.backlog, posts: [STALLED.url, TRACES.url] });
  let account = await readAccount(H);
  assert.deepEqual([account.outreach.message, account.outreach.runId, account.outreach.ranking.basis, account.outreach.posts, typeof account.reevaluation.recordedAt], [note.again, asked, 'reevaluation', [saved(STALLED, NORA), saved(TRACES, NORA)], 'string']);
  // Posts are named in it as in a run: the record still holds the last search's results and the finding.
  assert.deepEqual((await reevaluate(H, { person: NORA.key, message: note.again, findings: [id.backlog], posts: [TRACES.url, STALLED.url] })).posts, [TRACES.url, STALLED.url]);
  // An empty list takes them off, and then nothing is left to keep.
  await reevaluate(H, { person: NORA.key, message: note.again, findings: [id.backlog], posts: [] });
  await reevaluate(H, { person: NORA.key, message: note.again, findings: [id.backlog] });
  assert.equal('posts' in (await readAccount(H)).outreach, false);
  // Re-ranked to somebody else, the first person's links do not follow, and the new person's own posts
  // are linked for them and no one else's.
  await reevaluate(H, { person: NORA.key, message: note.again, findings: [id.backlog], posts: [STALLED.url] });
  assert.equal('posts' in (await reevaluate(H, { person: IRIS.key, message: note.irisFirst, findings: [id.backlog] })), false);
  await assert.rejects(reevaluate(H, { person: IRIS.key, message: note.irisFirst, findings: [id.backlog], posts: [STALLED.url] }), NOT_THEIRS(IRIS));
  assert.deepEqual((await reevaluate(H, { person: IRIS.key, message: note.irisFirst, findings: [id.backlog], posts: [IRISES.url] })).posts, [IRISES.url]);
  account = await readAccount(H);
  assert.deepEqual([account.outreach.person, account.outreach.posts, signals.firstContact(account)], [IRIS.key, [saved(IRISES, IRIS)], { person: IRIS.key, from: 'recommendation' }]);
  // A call for the others that carries no id records nothing here either. What the re-evaluation's own
  // turn records beside its first, and which links it keeps, is the next test's.
  await assert.rejects(others(H, { options: [] }), /No research run is open for harbor\.example\.com\. A re-evaluation of the saved record is open, and only its own turn records in it/);
  await updateAccount(H, (a) => void (a.reevaluation = { ...a.reevaluation, closedAt: new Date().toISOString(), outcome: 'recorded' }));

  // ------------------------------------------------ A refresh
  // Another run opens and its own search of X replaces the last run's results. What the recommendation
  // linked was saved with it, so it is still read whole, though the record no longer holds that result.
  await admit(H);
  await searched(H, [FRESH, NORA]);
  account = await readAccount(H);
  assert.deepEqual([account.signals.receipts.map((receipt) => receipt.url), urlsOf(signals.ownPosts(account, NORA.key)), signals.ownPosts(account, IRIS.key)], [[FRESH.url], [FRESH.url, TRACES.url], []]);
  const review = await research.reviewAccount(H);
  assert.deepEqual([review.outreach.person, review.outreach.recordedInThisRun, review.outreach.posts, review.ownPosts.people.map((entry) => entry.person)], [IRIS.key, false, [read(IRISES, IRIS)], [NORA.key]]);
  // The refresh records again from what it holds. A post only the earlier run's search returned is not
  // linked on its word, nothing is carried over inside a run, and what this run read is linked.
  await assert.rejects(recommend(H, { person: NORA.key, message: note.nora, findings: [id.backlog], posts: [STALLED.url] }), NOT_THEIRS(NORA));
  assert.equal('posts' in (await recommend(H, { person: IRIS.key, message: note.irisFirst, findings: [id.backlog] })), false);
  const fresh = await recommend(H, { person: NORA.key, message: note.nora, findings: [id.backlog], posts: [FRESH.url, TRACES.url] });
  assert.deepEqual([fresh.posts, fresh.leads], [[FRESH.url, TRACES.url], id.backlog]);
  await assert.rejects(others(H, { options: [{ person: IRIS.key, message: note.iris, posts: [IRISES.url] }] }), NOT_THEIRS(IRIS));
  await others(H, { options: [{ person: IRIS.key, message: note.iris, findings: [id.backlog] }] });
  account = await readAccount(H);
  assert.deepEqual([account.outreach.posts, account.outreach.runId === account.run.id, account.additionalOutreach.map((entry) => [entry.person, 'posts' in entry])], [[saved(FRESH, NORA), saved(TRACES, NORA)], true, [[IRIS.key, false]]]);
  await research.settleRun(H, 'completed');
});

test('a re-evaluation decides the others again beside the first it recorded, and each keeps the links saved for its own person, also one the record can no longer name', async () => {
  // The list as a run before the last refresh saved it, where the refresh did not record it again: Iris,
  // on her own post. That refresh's search replaced the results the post came from, so the record no
  // longer offers it. The link was saved whole, her handle is still verified, and it is read as saved.
  await updateAccount(H, (account) => void (account.additionalOutreach = [{ person: IRIS.key, message: note.iris, findings: [], posts: [saved(IRISES, IRIS)], at: AT, runId: 'an-earlier-run' }]));
  let account = await readAccount(H);
  assert.deepEqual(
    [account.outreach.person, urlsOf(account.outreach.posts), urlsOf(signals.ownPosts(account, IRIS.key)), signals.standingOptions(account).map((entry) => [entry.person, entry.message, entry.posts])],
    [NORA.key, [FRESH.url, TRACES.url], [], [[IRIS.key, note.iris, [read(IRISES, IRIS)]]]],
  );
  // With nothing open, nothing is recorded.
  await assert.rejects(others(H, { options: [] }), /No research run is open for harbor\.example\.com/);

  // ------------------------------------------------ Only its own turn, and only beside its own first
  await updateAccount(H, (a) => void (a.reevaluation = { id: randomUUID(), startedAt: new Date().toISOString(), before: {} }));
  const asked = (await readAccount(H)).reevaluation.id;
  const [reevaluate, beside] = [recommendAs(asked), othersAs(asked)];
  const held = JSON.stringify((await readAccount(H)).additionalOutreach);
  await assert.rejects(others(H, { options: [] }), /A re-evaluation of the saved record is open, and only its own turn records in it/);
  await assert.rejects(othersAs(randomUUID())(H, { options: [{ person: IRIS.key, message: note.irisFirst }] }), /only its own turn records in it/);
  // The first is the refresh's until this turn records it again. Until then nothing is kept or cleared.
  await assert.rejects(beside(H, { options: [] }), /The first recommendation has not been recorded in this re-evaluation/);
  await assert.rejects(beside(H, { options: [{ person: IRIS.key, message: note.irisFirst }] }), /The first recommendation has not been recorded in this re-evaluation/);
  assert.equal(JSON.stringify((await readAccount(H)).additionalOutreach), held);
  // It records the first again for the same person and says nothing of posts: her links stay with it.
  assert.deepEqual((await reevaluate(H, { person: NORA.key, message: note.again, findings: [id.backlog] })).posts, [FRESH.url, TRACES.url]);

  // ------------------------------------------------ The others keep their own person's links
  // Iris is kept beside the first with a new note and nothing said of posts. The link saved with hers
  // stays, though the record could not name it again, and it carries the recommendation as it did: no
  // finding is cited for her, and none has to be.
  const answer = await beside(H, { options: [{ person: IRIS.key, message: note.irisFirst }] });
  assert.deepEqual([answer.recorded, answer.first, answer.options], [true, NORA.key, [{ person: IRIS.key, findings: [], posts: [IRISES.url] }]]);
  account = await readAccount(H);
  assert.deepEqual(
    [account.outreach.person, urlsOf(account.outreach.posts), account.additionalOutreach.map((entry) => [entry.person, entry.message, entry.findings, entry.posts, entry.runId]), typeof account.reevaluation.othersRecordedAt],
    [NORA.key, [FRESH.url, TRACES.url], [[IRIS.key, note.irisFirst, [], [saved(IRISES, IRIS)], asked]], 'string'],
  );
  const review = await research.reviewAccount(H);
  assert.deepEqual(review.additionalOutreach.map((entry) => [entry.person, entry.message, entry.posts, typeof entry.version]), [[IRIS.key, note.irisFirst, [read(IRISES, IRIS)], 'string']]);

  // What is refused leaves the list as it was. A post that is named is checked as in a run, against what
  // the record holds today: the one kept for her is not among her posts there, so naming it is refused.
  const list = JSON.stringify(account.additionalOutreach);
  const refused = (options, why) => assert.rejects(beside(H, { options }), why);
  await refused([{ person: IRIS.key, message: note.irisFirst, posts: [IRISES.url] }], new RegExp('the one for “iris-vale” was refused\\. ' + NOT_THEIRS(IRIS).source));
  // An empty list takes her links off, and then nothing is left for hers to rest on.
  await refused([{ person: IRIS.key, message: note.irisFirst, posts: [] }], /the one for “iris-vale” was refused\. It cites no published finding a rep can raise today, and links no post this person wrote in the last three months/);
  // A link is kept only for the person it was saved for. Somebody the list never held has none to keep,
  // nobody is linked a colleague's post, and the first one's person is never among the others.
  await refused([{ person: LENA.key, message: note.lena }], /the one for “lena-ortiz” was refused\. It cites no published finding a rep can raise today, and links no post this person wrote in the last three months/);
  await refused([{ person: LENA.key, message: note.lena, findings: [id.backlog], posts: [FRESH.url] }], NOT_THEIRS(LENA));
  await refused([{ person: NORA.key, message: note.nora, posts: [FRESH.url] }], /the one for “nora-lindqvist” was refused\. They are who the first recommendation is for/);
  assert.equal(JSON.stringify((await readAccount(H)).additionalOutreach), list);

  // ------------------------------------------------ Its turn outlives it
  await updateAccount(H, (a) => void (a.reevaluation = { ...a.reevaluation, closedAt: new Date().toISOString(), outcome: 'recorded' }));
  const OVER = /that re-evaluation is over: its turn was closed, or its time ran out\. Nothing was recorded, and what the account holds now stands/;
  await assert.rejects(beside(H, { options: [] }), OVER);
  await assert.rejects(beside(H, { options: [{ person: IRIS.key, message: note.iris }] }), OVER);
  // Research is admitted and the old turn records now, with a run open that it did not do. It is refused
  // by its id, for a list and for none, and so is a turn started for another run.
  await admit(H);
  const run = (await readAccount(H)).run.id;
  await assert.rejects(beside(H, { options: [] }), OVER);
  await assert.rejects(beside(H, { options: [{ person: IRIS.key, message: note.iris }] }), OVER);
  await assert.rejects(othersAs(randomUUID())(H, { options: [] }), /This turn was started for another run of harbor\.example\.com than the one open now, and records nothing in it/);
  // The run's own turn is held to the rule a run always had: the first is the re-evaluation's until this
  // run records it, so nothing is kept beside it yet.
  const inRun = othersAs(run);
  await assert.rejects(inRun(H, { options: [{ person: IRIS.key, message: note.irisFirst, findings: [id.backlog] }] }), /The first recommendation has not been recorded in this run/);
  assert.equal(JSON.stringify((await readAccount(H)).additionalOutreach), list);

  // ------------------------------------------------ A research run carries nothing over
  // The run records its own first and says nothing of posts, and none is kept for it. The same holds
  // for the others: a link is kept across a re-evaluation of the saved record, never by a run, which
  // links from what it holds itself. So Iris's is no longer carried by a post, and takes a finding.
  assert.equal('posts' in (await recommendAs(run)(H, { person: NORA.key, message: note.nora, findings: [id.backlog] })), false);
  await assert.rejects(inRun(H, { options: [{ person: IRIS.key, message: note.irisFirst }] }), /the one for “iris-vale” was refused\. It cites no published finding a rep can raise today, and links no post this person wrote in the last three months/);
  assert.equal(JSON.stringify((await readAccount(H)).additionalOutreach), list);
  await inRun(H, { options: [{ person: IRIS.key, message: note.irisFirst, findings: [id.backlog] }] });
  account = await readAccount(H);
  assert.deepEqual([account.outreach.runId, 'posts' in account.outreach, account.additionalOutreach.map((entry) => [entry.person, entry.findings, 'posts' in entry, entry.runId])], [run, false, [[IRIS.key, [id.backlog], false, run]]]);
  await research.settleRun(H, 'completed');
});

test('a post an earlier run kept can be linked, and a recommendation that links a post a fresh check refuses is taken down', async () => {
  const T = 'tidewater.example.com';
  await open(T);
  // An account as an earlier run left it: one post kept for Nora's page, which no run adds to now.
  const READ = new Date(Date.now() - 3 * DAY).toISOString();
  const keptPost = { id: 'post-hers', person: { ...NORA }, source: { url: STALLED.url, canonical: STALLED.canonical, publisher: 'X', date: STALLED.date, passage: STALLED.text, author: { ...NORA }, relation: 'employee_statement', supports: 'What Nora Lindqvist says about her own work.', readAt: READ, checked: 'page' }, recordedAt: READ, confirmedAt: READ, runId: 'an-earlier-run' };
  await updateAccount(T, (account) => void (account.signals = { status: 'available', runId: account.run.id, startedAt: account.run.startedAt, orgs: [], findings: [], tools: [], posts: [keptPost] }));
  // This run's search returned a post of Iris's, and two under addresses that name a verified handle.
  await searched(T, [IRISES, IRIS], [BORROWED, NORA], [LIFTED, IRIS]);
  let account = await readAccount(T);
  assert.deepEqual([signals.ownPosts(account, NORA.key).map((held) => [held.url, held.from]), urlsOf(signals.ownPosts(account, IRIS.key))], [[[BORROWED.url, 'search'], [STALLED.url, 'kept']], [IRISES.url, LIFTED.url]]);

  const noraNote = 'Nora runs engineering and wrote about telling when a migration job has stalled. Ask who finds out first today.';
  const first = await recommend(T, { person: NORA.key, message: noraNote, posts: [STALLED.url, BORROWED.url] });
  assert.deepEqual(first, { recorded: true, person: NORA.key, findings: [], posts: [STALLED.url, BORROWED.url] });
  await others(T, { options: [{ person: IRIS.key, message: note.iris, posts: [IRISES.url] }] });

  // Three other cards cite a finding saved before this post's attribution was corrected.
  // Iris also has her own verified post. Lena has an independent finding. Theo has only this finding.
  await updateAccount(T, (account) => {
    const stamp = { kind: 'Engineering work', strength: 'moderate', recordedAt: READ, confirmedAt: READ, runId: 'an-earlier-run' };
    account.signals.findings = [
      { ...stamp, id: 'rota', title: 'Package review rota', summary: BORROWED.text, people: [NORA],
        sources: [{ ...keptPost.source, url: BORROWED.url, canonical: BORROWED.canonical, date: BORROWED.date, passage: BORROWED.text }] },
      { ...stamp, id: 'backlog', title: 'Package review backlog', summary: backlogWords, people: [],
        sources: [{ url: BACKLOG, canonical: BACKLOG.replace('https://', ''), publisher: account.domain, date: dayOf(6), passage: backlogWords, relation: 'company_engineering', supports: backlogWords, readAt: READ }] },
    ];
    const iris = account.additionalOutreach[0];
    iris.findings = ['rota'];
    account.additionalOutreach.push(
      { person: THEO.key, message: 'Ask Theo who reviews packages.', findings: ['rota'], at: READ, runId: account.run.id },
      { person: LENA.key, message: note.lena, findings: ['rota', 'backlog'], at: READ, runId: account.run.id },
    );
  });

  // A source is checked again and X shows the post on another account than its address names. It is not
  // Nora's, so the recommendation written from it is not kept without it: it is taken down whole. The
  // search's result under that address goes too. The post kept for her and the one for Iris are untouched.
  const cite = (entry, who) => ({ title: 'The package review rota was handed to a script', summary: 'A post says the package review rota was handed over to a script and that nobody misses it.', kind: 'Engineering work', strength: 'weak', state: 'open', team: 'Engineering', forRep: { changes: ['what'], whose: 'The engineering group', action: 'Ask what the script does with a package it cannot review.' }, sources: [{ url: entry.url, date: entry.date, passage: entry.text, relation: 'employee_statement', supports: `${who.name} says what the team changed.` }] });
  await assert.rejects(finding(T, cite(BORROWED, NORA)), /Nothing was published: no source could be confirmed\. .*not @noral’s, so it is not @noral’s words/);
  account = await readAccount(T);
  assert.deepEqual([account.outreach, account.additionalOutreach.map((entry) => [entry.person, entry.findings, urlsOf(entry.posts ?? [])]), account.signals.posts, account.signals.receipts.map((receipt) => receipt.url)], [undefined, [[IRIS.key, [], [IRISES.url]], [LENA.key, ['backlog'], []]], [keptPost], [IRISES.url, LIFTED.url]]);
  assert.deepEqual([signals.standingOutreach(account), urlsOf(signals.ownPosts(account, NORA.key))], [undefined, [STALLED.url]]);
  // It cannot be linked again on the strength of having been returned once.
  await assert.rejects(recommend(T, { person: NORA.key, message: noraNote, posts: [BORROWED.url] }), NOT_THEIRS(NORA));

  // Recorded again from what stands, the first is kept. The same holds for one of the others: the one
  // that links the refused post goes, and the first is exactly as it was.
  await recommend(T, { person: NORA.key, message: noraNote, posts: [STALLED.url] });
  await others(T, { options: [{ person: IRIS.key, message: note.iris, posts: [LIFTED.url, IRISES.url] }] });
  const kept = (await readAccount(T)).outreach;
  await assert.rejects(finding(T, cite(LIFTED, IRIS)), /Nothing was published: no source could be confirmed\./);
  account = await readAccount(T);
  assert.deepEqual([account.outreach, 'additionalOutreach' in account, account.signals.receipts.map((receipt) => receipt.url), urlsOf(signals.ownPosts(account, IRIS.key))], [kept, false, [IRISES.url], [IRISES.url]]);
  assert.deepEqual(signals.standingOutreach(account).posts, [read(STALLED, NORA)]);
});

// What only the account agent can do is held by what it is told. No test can show that a model follows it.
test('the account agent is told where the posts are, when one is linked and for whom, and that a post is never a reason to claim intent', () => {
  const text = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
  const root = text('../agent/instructions.md');
  assert.match(root, /When the person you recommend wrote a post that explains the recommendation, link it: give its address in `posts`\. `review_account` lists under `ownPosts` what each published person wrote that the record holds as their own words/);
  assert.match(root, /also when no finding was published from one/);
  assert.match(root, /A post explains a recommendation when your note rests on what the post says: it shows why this person is the one to ask, or it is where your question comes from/);
  assert.match(root, /Look there each time you record a recommendation, the first one and each of the others, also for a person published late in the run whose posts `signals` read in its follow-up/);
  assert.match(root, /Then say in the note what they wrote about, in plain words a rep can check against the post, and put the question it leads to/);
  assert.match(root, /Leave `posts` out when none of theirs explains it: most recommendations rest on findings alone/);
  assert.match(root, /A linked post is not cited as a finding and carries no reason to write now/);
  assert.match(root, /the note never says they want help, are unhappy with a tool or are looking to buy/);
  assert.match(root, /A post is linked only for the person who wrote it\./);
  assert.match(root, /In a re-evaluation, recording the recommendation again for the same person keeps the posts it linked when you leave `posts` out/);
  assert.match(root, /\*\*Each rests on evidence\.\*\* Cite at least one published finding whose `timing` is `current` or `due`\. When what a person wrote themselves is the reason to write to them and no finding was published from it, link that post in `posts` instead/);
  // What was already said of posts and of a recommendation still is.
  assert.match(root, /the page has one list of signals and no list of posts beside it/);
  assert.match(root, /Only a published finding is cited/);
  assert.match(root, /\*\*Which finding leads is decided here, once\.\*\*/);

  const tool = signalTools.recommend_outreach;
  assert.match(tool.description, /link it in `posts`, by its address as review_account lists it for them under `ownPosts`/);
  assert.match(tool.description, /the server refuses anybody else’s, an address the record does not hold, and one on a handle not verified for them, and then records nothing/);
  assert.match(tool.inputSchema.shape.posts.description, /Link a post only when your note rests on what it says, and say in the note what they wrote about/);
  assert.match(tool.inputSchema.shape.posts.description, /In a re-evaluation, leaving it out keeps the links already saved for the same person, and an empty list takes them off/);
  assert.match(tool.inputSchema.shape.posts.description, /is never grounds to say they want help, are unhappy with a tool or are looking to buy/);
  assert.match(outreachOptionsTool.description, /or links in `posts` a verified post that person wrote in the last three months that explains why they are the one to write to\. A post is linked only for its own author/);
  assert.match(text('../agent/subagents/outreach/instructions.md'), /`recommended\.posts`, when the brief has it, are posts this contact wrote themselves, verified as their own words, which the note rests on/);
  // Both tool files hand the whole input to the library, so the posts reach its check and nothing else does.
  assert.ok(text('../agent/tools/recommend_outreach.ts').includes('recommendOutreach(domain, outreach, undefined, { turnFor: turnFor(ctx) })'));
  assert.ok(text('../agent/tools/recommend_outreach_options.ts').includes('recommendOutreachOptions(domain, { options }, undefined, { turnFor: turnFor(ctx) })'));
  // No tool publishes a post by itself, and none was added for this.
  assert.deepEqual([signalTools.publish_post, existsSync(fileURLToPath(new URL('../agent/subagents/signals/tools/publish_post.ts', import.meta.url)))], [undefined, false]);

  // Nothing here knows an account, a person or a post: which post explains a recommendation comes from the run.
  for (const path of ['../agent/instructions.md', '../agent/subagents/outreach/instructions.md', '../lib/signal-tools.ts', '../lib/signals.ts', '../lib/slack-report.ts', '../lib/outreach.ts', '../lib/research.ts', '../lib/x-authorship.ts', '../../web/lib/x-authorship.ts', '../../web/lib/model.ts', '../../web/components/records.tsx'])
    assert.doesNotMatch(text(path), /chainguard|maxime|gr[eé]au|bigquery|harbor systems|lindqvist/i, path);
});
