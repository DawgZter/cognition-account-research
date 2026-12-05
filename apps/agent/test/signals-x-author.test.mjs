// Whose words a post on X is published as, and what it can be evidence of. Nothing here reaches X or any
// provider: X's embed service is a stand-in that answers by a post's id, as X does, whatever handle the
// address was written with. The companies, their people, the accounts and every post are invented.
//
// The search path (lib/x-signals.ts) hands on a post only when X returns it under a handle verified for
// the account. These tests hold the same for a post that is published directly, by its address or from a
// receipt: it is the words of the account X shows it on, and that account is the company's or a person's
// only through a handle verified for them. The name an account shows, and the name a caller gives, tie a
// post to nobody. A post on any other account is kept as a third party's: it cannot show that a tool is
// in use, and by itself it names nobody a rep would write to.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

for (const name of ['VERCEL', 'ACCOUNT_STORE', 'RESEARCH_MODEL', 'GITHUB_TOKEN', 'RESEARCH_MAX_SOURCE_READS', 'RESEARCH_MAX_GITHUB_READS']) delete process.env[name];
process.env.ACCOUNT_STORE_DIR = join(mkdtempSync(join(tmpdir(), 'signals-x-author-')), 'accounts');

const { emptyAccount, newRun, readAccount, updateAccount } = await import('../lib/store.ts');
const signals = await import('../lib/signals.ts');
const { outreachBrief } = await import('../lib/outreach.ts');

// ---------------------------------------------------------------- An invented account
const domain = 'author.example.com';
const AT = '2026-03-01T09:00:00.000Z';
const GRACE = { name: 'Grace Hopper', key: 'grace-hopper' };
const ADA = { name: 'Ada Lovelace', key: 'ada-lovelace' };
const person = (key, name, title) => ({
  key,
  name,
  firstName: name.split(' ')[0],
  lastName: name.split(' ').slice(1).join(' '),
  title,
  linkedinUrl: 'https://www.linkedin.com/in/' + key,
  source: 'test',
  foundBy: [],
  evidence: { role: [], company: [], identity: [] },
  observedAt: AT,
  publishedAt: AT,
  email: { status: 'pending' },
  phone: { status: 'pending' },
});
// Ada and Grace are published to the buying group. The account holds three verified X handles, each as
// lib/x-signals.ts saves one: Grace's own, which an independent public page ties to her, the company's,
// and that of Mira Stone, whom the company's team page names and the account does not hold. Nothing is
// verified for Ada. A handle that only a provider's profile states is not verified: the tests at the end
// of this file hold what that means for a post on it.
const seed = (site) =>
  updateAccount(
    site,
    (account) => {
      account.identity = { status: 'resolved', source: 'test', name: 'Example Systems' };
      account.people = Object.fromEntries([person(ADA.key, ADA.name, 'Chief Technology Officer'), person(GRACE.key, GRACE.name, 'VP of Engineering')].map((entry) => [entry.key, entry]));
      const held = (record) => ({ ...record, verifiedAt: AT, runId: account.run.id });
      account.x = {
        handles: [
          held({ handle: 'gracehopper', owner: 'person', person: 'Grace Hopper', evidence: { kind: 'anchor', url: 'https://github.com/grace-hopper', anchor: 'GitHub profile', shown: 'Grace Hopper gives x.com/gracehopper as their X account.', person: 'grace-hopper' } }),
          held({ handle: 'ExampleHQ', owner: 'account', evidence: { kind: 'page', url: `https://${site}/`, tie: 'site_link', shown: '[X](https://x.com/ExampleHQ)' } }),
          held({ handle: 'mirastone', owner: 'person', person: 'Mira Stone', evidence: { kind: 'page', url: `https://${site}/team`, tie: 'card', shown: '### Mira Stone [X](https://x.com/mirastone)' } }),
        ],
        searches: [],
      };
    },
    () => emptyAccount(site, newRun('first', 'agent', 'test model')),
  );

// ---------------------------------------------------------------- X, as a stand-in
// Each post is on one account, which shows whatever name its owner typed.
const HERS = '1900000000000000001';
const FAN = '1900000000000000002';
const ADAS = '1900000000000000003';
const COMPANY = '1900000000000000004';
const MIRAS = '1900000000000000005';
const UNSIGNED = '1900000000000000006';
const LATER = '1900000000000000007';
const STRANGER = '1900000000000000008';
const posts = new Map([
  // Grace's own post, on the handle verified for her. The account shows a nickname.
  [HERS, { handle: 'gracehopper', name: 'Amazing Grace', text: 'We moved 40 services off Java 8 this quarter and the last 12 are the hard ones.' }],
  // Somebody else's account, which shows Grace's name. It is not the handle verified for her.
  [FAN, { handle: 'grace_h_fan', name: 'Grace Hopper', text: 'Our platform team stopped writing Java by hand and now reviews what Cursor writes for us.' }],
  // An account that shows Ada's name. No handle is verified for Ada at all.
  [ADAS, { handle: 'ada_builds', name: 'Ada Lovelace', text: 'Half of our backlog of dependency upgrades is still waiting for someone to pick it up.' }],
  [COMPANY, { handle: 'ExampleHQ', name: 'Example Systems Engineering', text: 'Our engineers retired the last Java 8 build agent today after two years of migration work.' }],
  [MIRAS, { handle: 'mirastone', name: 'mira', text: 'Trying a coding agent on our build pipeline this week and it already fixed two flaky tests.' }],
  // X answers for this one without saying whose account it is on.
  [UNSIGNED, { name: 'Grace Hopper', text: 'Nobody can say whose account this post about the Java 8 retirement is on.' }],
]);
// Two posts X is never asked for with success: a search of X saved a receipt for each (see below).
const RECEIVED = { hers: 'Hiring two engineers to finish the Java 8 retirement before the summer freeze.', theirs: 'We rolled Cursor out to every engineer on the platform team last month.' };
const x = { down: false, asked: [] };
const http = async (address) => {
  const url = new URL(address);
  assert.equal(url.host, 'publish.twitter.com', 'no other host is asked directly');
  const id = new URL(url.searchParams.get('url')).pathname.split('/').at(-1);
  x.asked.push(id);
  if (x.down) return new Response('{}', { status: 503 });
  const post = posts.get(id);
  if (!post) return new Response('{}', { status: 404 });
  const signature = post.handle ? `${post.name} (@${post.handle}) <a href="https://twitter.com/${post.handle}/status/${id}?ref_src=twsrc%5Etfw">March 3, 2026</a>` : `${post.name} <a href="https://twitter.com/i/status/${id}">March 3, 2026</a>`;
  return Response.json({ author_name: post.name, ...(post.handle ? { author_url: 'https://twitter.com/' + post.handle } : {}), html: `<blockquote class="twitter-tweet"><p lang="en" dir="ltr">${post.text}</p>&mdash; ${signature}</blockquote>` });
};
const deps = {
  read: async (url) => assert.fail('a post on X is asked of X, and nothing else is read here: ' + url),
  http,
};
const address = (handle, id) => `https://x.com/${handle}/status/${id}`;
const words = (id) => posts.get(id).text;
const cite = (url, passage, over = {}) => ({ url, passage, relation: 'employee_statement', supports: 'What the post says about the Java 8 retirement and the tools around it.', ...over });
const publish = (title, sources, over = {}) => signals.publishFinding(domain, { title, summary: 'What the cited posts say about the Java 8 retirement and the tools the team uses for it.', kind: 'Engineering work', strength: 'weak', sources, ...over }, deps);
const sourcesOf = async (id) => (await readAccount(domain)).signals.findings.find((finding) => finding.id === id).sources;
const NOT_VERIFIED = (handle, site = domain) => new RegExp(`@${handle} is not an X account verified as ${site.replaceAll('.', '\\.')}’s or as one of its people’s, so this post was saved as a third party’s \\(press\\), not as employee_statement\\.`);

test('a post published by its address is the words of the account X shows it on, and a display name ties it to nobody', async () => {
  await seed(domain);
  // Every source claims a person at the company wrote it, and three of them name a buying-group member.
  const first = await publish('What people and the company posted about the Java 8 retirement', [
    cite(address('gracehopper', HERS), words(HERS), { author: { name: 'Somebody Else', role: 'Intern' } }),
    cite(address('grace_h_fan', FAN), words(FAN), { author: { name: 'Grace Hopper', role: 'VP of Engineering' } }),
    cite(address('ada_builds', ADAS), words(ADAS), { author: { name: 'Ada Lovelace', role: 'Chief Technology Officer' } }),
    cite(address('examplehq', COMPANY), words(COMPANY), { author: { name: 'Grace Hopper' } }),
    cite(address('mirastone', MIRAS), words(MIRAS)),
  ]);
  // All five are public posts that hold their passage, so all five are kept.
  assert.deepEqual([first.published, first.sources, first.leftOut, first.peopleLeftOut], [true, 5, undefined, undefined]);
  const saved = await sourcesOf(first.id);
  assert.deepEqual(
    saved.map((entry) => [entry.author, entry.relation]),
    [
      // The handle is verified as Grace's, so the post is hers, whatever the account shows and the caller said.
      [{ name: 'Grace Hopper', key: 'grace-hopper' }, 'employee_statement'],
      // An account that shows Grace's name, on a handle that is not hers: named as X shows it, with the
      // handle, joined to nobody, and a third party's words. The title the caller gave is not saved either.
      [{ name: 'Grace Hopper (@grace_h_fan)' }, 'press'],
      // The same for Ada, for whom no handle is verified.
      [{ name: 'Ada Lovelace (@ada_builds)' }, 'press'],
      // The company's own account is the company speaking, not a named person at it.
      [{ name: 'Example Systems' }, 'company_engineering'],
      // A handle the company's own page ties to somebody the account does not hold: their own words,
      // under their name, and no key.
      [{ name: 'Mira Stone (@mirastone)' }, 'employee_statement'],
    ],
  );
  // Only the post on Grace's verified handle is joined to a person on the account.
  assert.deepEqual(saved.map((entry) => entry.author.key).filter(Boolean), ['grace-hopper']);
  assert.deepEqual([saved[0].publisher, saved[0].date, saved[0].checked, saved[0].canonical], ['X', '2026-03-03', 'page', 'x.com/gracehopper/status/' + HERS]);
  // The caller is told which sources were kept as less than they were cited as, and why.
  assert.deepEqual(first.adjusted.map((entry) => entry.url), [address('grace_h_fan', FAN), address('ada_builds', ADAS)]);
  assert.match(first.adjusted[0].reason, NOT_VERIFIED('grace_h_fan'));
  assert.match(first.adjusted[0].reason, /It supports “reported” at most, and by itself it ties nobody on the account to what it says\./);
});

test('an address that names another account than the one X shows the post on is left out, and one that names none is X’s to attribute', async () => {
  // The stranger's post, cited under the handle verified as Grace's. X answers by the id, for the
  // account the post is really on, so it is not published as her words.
  const borrowed = address('gracehopper', FAN);
  await assert.rejects(publish('A stranger’s post under a verified handle', [cite(borrowed, words(FAN), { author: { name: 'Grace Hopper' } })]), /Nothing was published: no source could be confirmed\. .*X shows this post on @grace_h_fan’s account, not @gracehopper’s/);
  // And a post X returns without an account cannot be published as anyone's words.
  await assert.rejects(publish('A post on nobody’s account', [cite(address('gracehopper', UNSIGNED), words(UNSIGNED))]), /X returned this post without saying whose account it is on/);

  // Beside a source that holds up, the borrowed address is left out with where the post really is. An
  // address that names no account is attributed by the account X shows the post on.
  const mixed = await publish('Grace on the last twelve services', [cite(borrowed, words(FAN)), cite(address('i', HERS), words(HERS), { author: { name: 'Ada Lovelace' } })]);
  assert.deepEqual([mixed.sources, mixed.leftOut.length, mixed.leftOut[0].url, mixed.adjusted], [1, 1, borrowed, undefined]);
  assert.match(mixed.leftOut[0].reason, new RegExp(`cite it by its own address, https://x\\.com/grace_h_fan/status/${FAN}, and say whose words they are\\.`));
  assert.deepEqual((await sourcesOf(mixed.id)).map((entry) => [entry.url, entry.author, entry.relation]), [[address('i', HERS), { name: 'Grace Hopper', key: 'grace-hopper' }, 'employee_statement']]);
  // Nothing saved anywhere joins the stranger's post to Grace.
  const everything = (await readAccount(domain)).signals.findings.flatMap((finding) => finding.sources);
  assert.deepEqual(everything.filter((entry) => entry.canonical.endsWith(FAN)).map((entry) => entry.author), [{ name: 'Grace Hopper (@grace_h_fan)' }]);
});

test('when X cannot be asked again, a receipt’s post is attributed by the account it was saved under, not by the name it carries', async () => {
  // What a search of X saves for a post it returned: the address under the account X showed it on, the
  // post's words, and a name. The second names Ada, on an account that is not verified for anybody.
  const [hers, theirs] = [address('gracehopper', LATER), address('someone_else', STRANGER)];
  const kept = await signals.saveReceipts(domain, [
    { url: hers, provider: 'X', kind: 'post', text: RECEIVED.hers, author: { name: 'Grace Hopper' }, date: '2026-03-04' },
    { url: theirs, provider: 'X', kind: 'post', text: RECEIVED.theirs, author: { name: 'Ada Lovelace' }, date: '2026-03-05' },
  ]);
  assert.equal(kept.saved, 2);
  x.down = true;
  try {
    const later = await publish('What was posted after the search', [cite(hers, RECEIVED.hers), cite(theirs, RECEIVED.theirs, { author: { name: 'Ada Lovelace' } })]);
    assert.equal(later.sources, 2);
    assert.deepEqual(
      (await sourcesOf(later.id)).map((entry) => [entry.checked, entry.provider, entry.author, entry.relation]),
      [
        ['provider', 'X', { name: 'Grace Hopper', key: 'grace-hopper' }, 'employee_statement'],
        // A receipt is no more of a link to the company than a pasted address is. The name it carries is
        // not X's word either: a search saves a post under the name the account holds for whoever the
        // handle was held for. So an account nothing ties to the company is named by its handle alone.
        ['provider', 'X', { name: '@someone_else' }, 'press'],
      ],
    );
    assert.deepEqual(later.adjusted.map((entry) => entry.url), [theirs]);
    // X was asked for both, and neither answer was needed to say whose they are.
    assert.ok(x.asked.includes(LATER) && x.asked.includes(STRANGER));
  } finally {
    x.down = false;
  }
});

test('a post on an account nothing ties to the company cannot put a tool in use there, or name a buying-group person, by itself', async () => {
  // The fan account's post, cited the way a careless reading would cite it: as Grace's own statement that
  // her team uses a competitor's tool, with her and Ada named as the people behind it.
  const fan = cite(address('grace_h_fan', FAN), words(FAN), { author: { name: 'Grace Hopper', role: 'VP of Engineering' }, supports: 'Grace Hopper says the platform team reviews what Cursor writes.' });
  const tool = (over = {}) => ({ name: 'Cursor', vendor: 'Anysphere', category: 'Coding agent', team: 'Platform', adoption: 'in_use', use: 'The platform team reviews what Cursor writes instead of writing Java by hand.', people: [{ name: 'Grace Hopper' }, ADA], sources: [fan], ...over });
  // No level of adoption that needs the company's own voice rests on it, and the refusal says why.
  for (const adoption of ['in_use', 'pilot', 'evaluating', 'declined', 'mentioned']) {
    const refused = signals.publishTool(domain, tool({ adoption }), deps);
    await assert.rejects(refused, /“Cursor” was not recorded as .*The confirmed sources here support “reported” at most\. .*@grace_h_fan is not an X account verified as author\.example\.com’s or as one of its people’s/, adoption);
  }
  // Nor on a post that reached here as a search's receipt, under an account that is not verified.
  await assert.rejects(signals.publishTool(domain, tool({ sources: [cite(address('someone_else', STRANGER), RECEIVED.theirs)] }), deps), /support “reported” at most\. .*@someone_else is not an X account verified/);
  assert.deepEqual((await readAccount(domain)).signals.tools, []);

  // The post is still usable for what it is, a third party's observation: the tool is recorded as
  // reported, and nobody on the account is named with it.
  const reported = await signals.publishTool(domain, tool({ adoption: 'reported' }), deps);
  assert.deepEqual([reported.published, reported.adoption, reported.sources, reported.adjusted.length], [true, 'reported', 1, 1]);
  assert.match(reported.peopleLeftOut, /^No person was saved with this record\. It rests only on posts on X from accounts that are not verified/);
  let account = await readAccount(domain);
  const [cursor] = account.signals.tools;
  assert.deepEqual([cursor.id, cursor.adoption, cursor.people, cursor.sources.map((entry) => [entry.relation, entry.author])], ['cursor--platform', 'reported', [], [['press', { name: 'Grace Hopper (@grace_h_fan)' }]]]);

  // A finding that rests on it alone is likewise nobody's: it is kept, and Grace is not named with it.
  const rumour = (sources) => signals.publishFinding(domain, { title: 'The platform team has stopped writing Java by hand', summary: 'A post says the platform team now reviews what Cursor writes instead of writing Java by hand.', kind: 'Tooling', strength: 'strong', people: [{ name: 'Grace Hopper' }], sources }, deps);
  const alone = await rumour([fan]);
  assert.deepEqual([alone.published, alone.sources, alone.adjusted.length, typeof alone.peopleLeftOut], [true, 1, 1, 'string']);
  account = await readAccount(domain);
  const held = () => account.signals.findings.find((finding) => finding.id === alone.id);
  assert.deepEqual([held().people, held().sources.map((entry) => [entry.relation, entry.author])], [[], [['press', { name: 'Grace Hopper (@grace_h_fan)' }]]]);
  // Nothing on the record now joins Grace or Ada to the fan account's post: no author, no person named.
  const citing = [...account.signals.findings, ...account.signals.tools].filter((record) => record.sources.some((entry) => entry.canonical.endsWith(FAN)) && record.sources.every((entry) => entry.relation === 'press'));
  assert.deepEqual([citing.length, citing.flatMap((record) => record.people), citing.flatMap((record) => record.sources).filter((entry) => entry.author.key)], [2, [], []]);

  // What is corroborated still carries its weight. Beside Grace's own post, on the handle verified as
  // hers, the same finding names her.
  const beside = await rumour([fan, cite(address('gracehopper', HERS), words(HERS))]);
  assert.deepEqual([beside.id, beside.sources, beside.peopleLeftOut], [alone.id, 2, undefined]);
  account = await readAccount(domain);
  assert.deepEqual([held().people, held().sources.map((entry) => entry.relation)], [[GRACE], ['press', 'employee_statement']]);
  // And the company's own account, cited as the company's engineering voice, can show a tool in use
  // and name who runs it.
  const own = await signals.publishTool(domain, tool({ name: 'Build agents', vendor: undefined, category: 'Workflow automation', use: 'The company’s engineers retired the last Java 8 build agent.', people: [ADA], sources: [cite(address('ExampleHQ', COMPANY), words(COMPANY), { relation: 'company_engineering' })] }), deps);
  assert.deepEqual([own.adoption, own.adjusted, own.peopleLeftOut], ['in_use', undefined, undefined]);
  assert.deepEqual((await readAccount(domain)).signals.tools.find((entry) => entry.id === own.id).people, [ADA]);
});

test('what the account saved before is corrected when a fresh check refuses it, and nothing else it holds is touched', async () => {
  const site = 'legacy.example.com';
  await seed(site);
  // Records as an earlier run saved them, when a post was tied to a person by the name its account shows:
  // the fan account's post as Grace's own statement, under its own address and under her handle.
  const READ = '2026-02-01T09:00:00.000Z';
  const borrowed = address('gracehopper', FAN);
  const own = address('grace_h_fan', FAN);
  const asHers = (url, passage) => ({ url, canonical: signals.canonicalUrl(new URL(url)), publisher: 'X', date: '2026-03-03', passage, author: { ...GRACE, role: 'VP of Engineering' }, relation: 'employee_statement', supports: 'Grace Hopper says what her team is doing.', readAt: READ, checked: 'page' });
  const blog = { url: `https://${site}/engineering/retiring-java-8`, canonical: `${site}/engineering/retiring-java-8`, publisher: site, date: '2026-01-12', passage: 'We are retiring every Java 8 service by June 30.', relation: 'company_engineering', supports: 'The platform team is retiring its Java 8 services.', readAt: READ, checked: 'page' };
  const earlier = (record) => ({ ...record, recordedAt: READ, confirmedAt: READ, runId: 'an-earlier-run' });
  const finding = (id, sources, over = {}) => earlier({ id, title: 'Saved earlier: ' + id, summary: 'What an earlier run read in these sources about the platform team’s work.', kind: 'Tooling', strength: 'strong', people: [GRACE], sources, ...over });
  const saved = (id, name, sources) => earlier({ id, name, category: 'Coding agent', team: 'Platform', adoption: 'in_use', use: 'The platform team uses it every day.', people: [GRACE], questions: [], sources });
  await updateAccount(site, (account) => {
    account.signals = {
      status: 'available',
      runId: account.run.id,
      startedAt: account.run.startedAt,
      orgs: [],
      findings: [finding('borrowed-only', [asHers(borrowed, words(FAN))]), finding('borrowed-and-blog', [blog, asHers(borrowed, words(FAN))], { kind: 'Deadline', date: '2026-06-30' }), finding('her-own', [asHers(address('gracehopper', HERS), words(HERS))])],
      tools: [saved('cursor--platform', 'Cursor', [asHers(own, words(FAN))]), saved('devin--platform', 'Devin', [asHers(address('gracehopper', HERS), words(HERS))])],
    };
    account.recommendation = { person: ADA.key, rationale: 'Ada leads the technology team.', basis: 'agent', at: READ };
    account.outreach = { person: GRACE.key, message: 'Grace runs engineering day to day. Ask her how the team reviews what Cursor writes.', whyNow: 'She wrote about it this month.', findings: ['borrowed-only'], at: READ, runId: 'an-earlier-run' };
  });
  const original = await readAccount(site);
  const selected = signals.standingOutreach(original, undefined, GRACE.key).version;
  assert.ok(selected);
  const before = original.signals;
  const byId = (list, id) => list.find((entry) => entry.id === id);

  // A refresh confirms the first finding by publishing it again. X now says the post is on another
  // account than its address names, so nothing is published, and the copy saved under that address
  // does not stay on the page as Grace's words.
  const recheck = (domain) => signals.publishFinding(domain, { id: 'borrowed-only', title: 'Saved earlier: borrowed-only', summary: 'Grace Hopper says the platform team reviews what Cursor writes.', kind: 'Tooling', strength: 'strong', people: [{ name: 'Grace Hopper' }], sources: [cite(borrowed, words(FAN))] }, deps);
  await assert.rejects(recheck(site), /Nothing was published: no source could be confirmed\. .*not @gracehopper’s, so it is not @gracehopper’s words\..* Anything the account had saved from the address you gave is taken down\./);
  let account = await readAccount(site);
  // The finding that rested on it alone is gone. The one that also cites the company's own page keeps
  // that page, its people, its dates and its history, and loses only the refused source.
  assert.deepEqual(account.signals.findings.map((entry) => entry.id), ['borrowed-and-blog', 'her-own']);
  assert.deepEqual(byId(account.signals.findings, 'borrowed-and-blog'), { ...byId(before.findings, 'borrowed-and-blog'), sources: [blog] });
  // Nothing else is touched: Grace's own post, both tools, and the receipts and organisations of the run.
  assert.deepEqual(byId(account.signals.findings, 'her-own'), byId(before.findings, 'her-own'));
  assert.deepEqual([account.signals.tools, account.signals.orgs], [before.tools, before.orgs]);
  // Grace's outreach note rested entirely on a fan's words. The buying group's independent first contact still stands.
  assert.equal(account.outreach, undefined);
  assert.equal(signals.standingOutreach(account, undefined, GRACE.key), undefined);
  assert.deepEqual(signals.firstContact(account), { person: ADA.key, from: 'buying_group' });
  assert.equal((await outreachBrief(site, GRACE.key, undefined, selected)).ready, false);
  assert.equal((await outreachBrief(site, GRACE.key)).recommended, undefined);

  // Repeat the correction with other forms of support for the primary.
  const herPost = { url: address('gracehopper', HERS), canonical: signals.canonicalUrl(new URL(address('gracehopper', HERS))), date: '2026-03-03', passage: words(HERS), author: GRACE };
  for (const [name, findings, posts, expected] of [
    ['other-finding', ['borrowed-only', 'her-own'], [], ['her-own']],
    ['own-post', ['borrowed-only'], [herPost], []],
    ['originally-unscoped', [], [], []],
  ]) {
    const other = name + '.example.com';
    await seed(other);
    await updateAccount(other, (record) => {
      record.signals = structuredClone(before);
      record.outreach = { person: GRACE.key, message: 'Ask Grace about the remaining Java services.', findings, posts, at: READ, runId: record.run.id };
    });
    await assert.rejects(recheck(other), /not @gracehopper’s words/);
    const kept = await readAccount(other);
    assert.deepEqual([kept.outreach.findings, kept.outreach.posts], [expected, posts], name);
    assert.ok(signals.standingOutreach(kept).version, name);
  }

  // The same post under its own address was saved as Grace's statement that her team uses Cursor. A
  // fresh check refuses that too: the publish fails, and the saved tool is lowered to what a third
  // party's post can carry, with nobody named.
  const cursor = { name: 'Cursor', category: 'Coding agent', team: 'Platform', adoption: 'in_use', use: 'The platform team uses it every day.', people: [{ name: 'Grace Hopper' }], sources: [cite(own, words(FAN))] };
  await assert.rejects(signals.publishTool(site, cursor, deps), /“Cursor” was not recorded as in use\..*support “reported” at most\./);
  account = await readAccount(site);
  assert.deepEqual(byId(account.signals.tools, 'cursor--platform'), { ...byId(before.tools, 'cursor--platform'), adoption: 'reported', people: [], sources: [{ ...asHers(own, words(FAN)), author: { name: 'Grace Hopper (@grace_h_fan)' }, relation: 'press' }] });
  // The tool that rests on Grace's own post, and the findings, are as they were.
  assert.deepEqual(byId(account.signals.tools, 'devin--platform'), byId(before.tools, 'devin--platform'));
  assert.deepEqual(account.signals.findings.map((entry) => [entry.id, entry.sources.length, entry.people]), [['borrowed-and-blog', 1, [GRACE]], ['her-own', 1, [GRACE]]]);

  // What is hers is confirmed again as hers: the same finding, its first date kept, this run's
  // confirmation added, and Grace still named.
  const hers = await signals.publishFinding(site, { id: 'her-own', title: 'Saved earlier: her-own', summary: 'Grace Hopper says the last twelve Java 8 services are the hard ones.', kind: 'Tooling', strength: 'strong', people: [{ name: 'Grace Hopper' }], sources: [cite(address('gracehopper', HERS), words(HERS))] }, deps);
  assert.deepEqual([hers.id, typeof hers.updated, hers.adjusted, hers.peopleLeftOut], ['her-own', 'string', undefined, undefined]);
  account = await readAccount(site);
  const confirmed = byId(account.signals.findings, 'her-own');
  assert.deepEqual([confirmed.recordedAt, confirmed.runId, confirmed.people, confirmed.sources.map((entry) => [entry.relation, entry.author])], [READ, account.run.id, [GRACE], [['employee_statement', GRACE]]]);
});

// ---------------------------------------------------------------- A handle only a provider's profile states
// The account's record of Grace's handle as a provider's profile gives it, and as the public check leaves
// it once an independent page has confirmed it, with the provider that first suggested it kept beside it.
const asCandidate = (site) =>
  updateAccount(site, (account) => {
    account.x.handles[0] = { handle: 'gracehopper', owner: 'person', person: 'Grace Hopper', evidence: { kind: 'profile', provider: 'Crustdata, through Deepline', person: 'grace-hopper', profileUrl: 'https://www.linkedin.com/in/grace-hopper' }, verifiedAt: AT, runId: account.run.id };
  });
const asConfirmed = (site) =>
  updateAccount(site, (account) => {
    account.x.handles[0] = { handle: 'gracehopper', owner: 'person', person: 'Grace Hopper', evidence: { kind: 'anchor', url: 'https://github.com/grace-hopper', anchor: 'GitHub profile', shown: 'Grace Hopper gives x.com/gracehopper as their X account.', person: 'grace-hopper' }, verifiedAt: AT, runId: account.run.id, suggested: { by: 'Crustdata, through Deepline', at: AT, runId: account.run.id } };
  });

test('a post on a handle that only a provider’s profile states is nobody’s own words until an independent page confirms the handle', async () => {
  const site = 'candidate.example.com';
  await seed(site);
  await asCandidate(site);
  const hers = cite(address('gracehopper', HERS), words(HERS), { author: { name: 'Grace Hopper', role: 'VP of Engineering' }, supports: 'Grace Hopper says the last twelve services are the hard ones.' });
  const finding = { title: 'Grace on the last twelve services', summary: 'A post says the last twelve Java 8 services are the hard ones.', kind: 'Engineering work', strength: 'weak', people: [{ name: 'Grace Hopper' }], sources: [hers] };

  // X shows the post on that account, and the account is on the record for Grace. It is there on a
  // provider's word alone, so the post is kept as a third party's: not her statement, not joined to her,
  // and named as X shows the account, never by the name the account holds for her.
  const first = await signals.publishFinding(site, finding, deps);
  assert.deepEqual([first.published, first.sources, first.adjusted.map((entry) => entry.url), typeof first.peopleLeftOut], [true, 1, [address('gracehopper', HERS)], 'string']);
  assert.match(first.adjusted[0].reason, /^@gracehopper is held for this account only as a candidate: a provider’s profile states it, and nothing independent confirms whose it is\. So this post was saved as a third party’s \(press\), not as employee_statement\./);
  assert.match(first.adjusted[0].reason, /It can be cited in their own voice once check_x_candidates confirms the handle\.$/);
  const saved = async () => (await readAccount(site)).signals.findings.find((entry) => entry.id === first.id);
  assert.deepEqual([(await saved()).people, (await saved()).sources.map((entry) => [entry.author, entry.relation])], [[], [[{ name: 'Amazing Grace (@gracehopper)' }, 'press']]]);
  // Nor can it put a tool in use at the company.
  const tool = { name: 'Cursor', category: 'Coding agent', team: 'Platform', adoption: 'in_use', use: 'The platform team reviews what Cursor writes.', people: [{ name: 'Grace Hopper' }], sources: [hers] };
  await assert.rejects(signals.publishTool(site, tool, deps), /“Cursor” was not recorded as in use\..*support “reported” at most\. .*@gracehopper is held for this account only as a candidate/);
  assert.deepEqual((await readAccount(site)).signals.tools, []);

  // When X cannot be asked again, a search's receipt stands in for the post. The name on that receipt
  // is the account's own name for whoever the handle was held for, which is the very attribution that is
  // not confirmed. It is not put on the post.
  await signals.saveReceipts(site, [{ url: address('gracehopper', LATER), provider: 'X', kind: 'post', text: RECEIVED.hers, author: { name: 'Grace Hopper' }, date: '2026-03-04' }]);
  x.down = true;
  try {
    const later = await signals.publishFinding(site, { ...finding, title: 'Hiring to finish the Java 8 retirement', sources: [cite(address('gracehopper', LATER), RECEIVED.hers)] }, deps);
    const kept = (await readAccount(site)).signals.findings.find((entry) => entry.id === later.id);
    assert.deepEqual([kept.people, kept.sources.map((entry) => [entry.checked, entry.author, entry.relation])], [[], [['provider', { name: '@gracehopper' }, 'press']]]);
  } finally {
    x.down = false;
  }

  // The public check confirms the handle on a page of its own. The same post, published again, is now
  // her statement, and she is named with it.
  await asConfirmed(site);
  const again = await signals.publishFinding(site, finding, deps);
  assert.deepEqual([again.id, again.adjusted, again.peopleLeftOut], [first.id, undefined, undefined]);
  assert.deepEqual([(await saved()).people, (await saved()).sources.map((entry) => [entry.author, entry.relation])], [[GRACE], [[GRACE, 'employee_statement']]]);
});

test('what was saved on a provider’s word is withheld from every reader, left as it was saved, and read again once the handle is confirmed', async () => {
  const site = 'withheld.example.com';
  await seed(site);
  await asCandidate(site);
  // Records as an earlier run saved them, while a provider's profile still counted as a verified handle:
  // Grace's post as her own statement, alone and beside the company's own page, and a tool resting on it.
  const READ = '2026-02-01T09:00:00.000Z';
  const post = { url: address('gracehopper', HERS), canonical: 'x.com/gracehopper/status/' + HERS, publisher: 'X', date: '2026-03-03', passage: words(HERS), author: { ...GRACE, role: 'VP of Engineering' }, relation: 'employee_statement', supports: 'Grace Hopper says the last twelve services are the hard ones.', readAt: READ, checked: 'page' };
  // The same post as a search of X cites it, by an address that names no account.
  const unnamed = { ...post, url: address('i', HERS), canonical: 'x.com/i/status/' + HERS };
  const blog = { url: `https://${site}/engineering/retiring-java-8`, canonical: `${site}/engineering/retiring-java-8`, publisher: site, date: '2026-01-12', passage: 'We are retiring every Java 8 service by June 30.', relation: 'company_engineering', supports: 'The platform team is retiring its Java 8 services.', readAt: READ, checked: 'page' };
  const earlier = (record) => ({ ...record, recordedAt: READ, confirmedAt: READ, runId: 'an-earlier-run' });
  const finding = (id, sources) => earlier({ id, title: 'Saved earlier: ' + id, summary: 'What an earlier run read in these sources about the platform team’s work.', kind: 'Tooling', strength: 'strong', people: [GRACE], sources });
  const tool = (id, name, sources) => earlier({ id, name, category: 'Coding agent', team: 'Platform', adoption: 'in_use', use: 'The platform team uses it every day.', people: [GRACE], questions: [], sources });
  const MESSAGE = 'Grace runs engineering day to day. Ask her which of the last twelve services is hardest.';
  await updateAccount(site, (account) => {
    account.signals = {
      status: 'available',
      runId: account.run.id,
      startedAt: account.run.startedAt,
      orgs: [],
      findings: [finding('her-post', [post]), finding('her-post-and-blog', [blog, post]), finding('blog-only', [blog]), finding('her-post-unnamed', [unnamed])],
      tools: [tool('devin--platform', 'Devin', [post]), tool('build-cache--platform', 'Build cache', [blog])],
    };
    account.outreach = { person: GRACE.key, message: MESSAGE, findings: ['her-post', 'blog-only'], at: READ, runId: 'an-earlier-run' };
  });
  const before = JSON.stringify((await readAccount(site)).signals);

  // Every record that cites the post as hers is withheld whole, since what it says was written from it.
  // What rests on the company's own page alone is read as ever.
  let account = await readAccount(site);
  assert.deepEqual(signals.withheldSignals(account), { findings: ['her-post', 'her-post-and-blog', 'her-post-unnamed'], tools: ['devin--platform'] });
  assert.deepEqual([signals.standingSignals(account).findings.map((entry) => entry.id), signals.standingSignals(account).tools.map((entry) => entry.id)], [['blog-only'], ['build-cache--platform']]);
  const back = signals.signalsReadback(account);
  assert.deepEqual([back.findings.map((entry) => entry.id), back.tools.map((entry) => entry.id), back.withheld.findings, back.withheld.tools], [['blog-only'], ['build-cache--platform'], ['her-post', 'her-post-and-blog', 'her-post-unnamed'], ['devin--platform']]);
  assert.match(back.withheld.note, /They come back by themselves once check_x_candidates confirms the handle\./);
  // Nothing of the post is in what a reader is handed: not its words, not what it was said to show.
  for (const leak of [words(HERS).slice(0, 40), 'Grace Hopper says', 'gracehopper']) assert.equal(JSON.stringify({ findings: back.findings, tools: back.tools }).includes(leak), false, leak);
  // The recommendation rests on a withheld finding, so its sentences are withheld too. Who it named, and
  // the finding it cites that still stands, are all that is handed on.
  const recommended = signals.standingOutreach(account);
  assert.deepEqual([recommended.person, 'message' in recommended, 'whyNow' in recommended, recommended.findings], [GRACE.key, false, false, ['blog-only']]);
  assert.match(recommended.messageWithheld, /^A recommendation was saved for this account and is withheld\./);
  // A withheld finding cannot be recommended on or named as the one to raise first.
  await assert.rejects(signals.recommendOutreach(site, { person: GRACE.key, message: MESSAGE, findings: ['her-post'] }), /Not published findings: her-post\./);
  await assert.rejects(signals.finishSignals(site, { top: 'her-post', stopReason: 'Every lane was searched.' }), /“her-post” is withheld: it cites a post on X as somebody’s own words on a handle nothing independent ties to them/);
  // Through all of it the saved record is as it was: nothing is deleted and nothing rewritten.
  assert.equal(JSON.stringify((await readAccount(site)).signals), before);

  // Published again from a source that stands, a finding is saved without that post and is read again.
  const reader = { http, read: async (url) => ({ content: '# Retiring Java 8\n\nWe are retiring every Java 8 service by June 30. The platform team owns the work.\n', url }) };
  const republished = await signals.publishFinding(site, { id: 'her-post-and-blog', title: 'Saved earlier: her-post-and-blog', summary: 'The engineering blog gives every Java 8 service a retirement date of June 30.', kind: 'Tooling', strength: 'strong', sources: [{ url: blog.url, passage: blog.passage, relation: 'company_engineering', supports: blog.supports }] }, reader);
  assert.deepEqual([republished.id, typeof republished.updated, republished.sources], ['her-post-and-blog', 'string', 1]);
  account = await readAccount(site);
  assert.deepEqual([signals.withheldSignals(account), signals.standingSignals(account).findings.map((entry) => entry.id).sort()], [{ findings: ['her-post', 'her-post-unnamed'], tools: ['devin--platform'] }, ['blog-only', 'her-post-and-blog']]);

  // The public check confirms the handle. Everything that was withheld is read again, as it was saved,
  // with nothing published again for it.
  await asConfirmed(site);
  account = await readAccount(site);
  assert.deepEqual(signals.withheldSignals(account), { findings: [], tools: [] });
  const restored = signals.signalsReadback(account);
  assert.deepEqual([restored.findings.map((entry) => entry.id).sort(), restored.tools.map((entry) => entry.id).sort(), 'withheld' in restored], [['blog-only', 'her-post', 'her-post-and-blog', 'her-post-unnamed'], ['build-cache--platform', 'devin--platform'], false]);
  assert.deepEqual(account.signals.findings.find((entry) => entry.id === 'her-post'), JSON.parse(before).findings.find((entry) => entry.id === 'her-post'));
  assert.deepEqual([signals.standingOutreach(account).message, signals.standingOutreach(account).findings], [MESSAGE, ['her-post', 'blog-only']]);
});
