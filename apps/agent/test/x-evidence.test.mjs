// What becomes of the posts a search of X returns: from the search, through the tools' own input schemas
// and the publish code, to what the account holds and what a reader of it is handed. Nothing here reaches
// xAI, X or any provider. xAI is a stand-in that answers with a list of posts, X's embed service is one
// that returns a post by its id under whoever wrote it, and pages are a map of text. The company, its
// people, the tools they name and every post are invented.
//
// The case is the one that used to end on nothing. A survey returns a leader's posts about the coding
// agents they run and try by themselves, the trouble they are having with one, and what is on their mind.
// The company's own account posts about work a finding already describes. A rep reads one list of signals
// and no list of posts, so a post is on the account only as a source of a finding or of a tool record:
//
//   a tool in one person's hands   a record of that person's own use, kept apart from any team's
//   concrete trouble with a tool   a finding, with that person named
//   something they are weighing    a finding of its own, resting on their post, with that person named
//   work a finding describes       one more source on that finding, beside the company's own, never a
//                                  second finding. The company's post and a person's are added alike
//   what a person works on         left out with why: it goes in the reply and not on the page
//   nothing about the work         left out, with why
//
// Where the line runs:
//
//   held in code   one person's own use names one person, rests on a source confirmed as their own words
//                  and takes no level that is a team's or a third party's. A post is somebody's own words
//                  only on a handle verified for them. A post on an account nothing ties to the company,
//                  and one on a handle that is only a candidate, is nobody's own words. The same record is
//                  never added twice. What rests on a handle that has become a candidate is withheld from
//                  every reader and comes back when it is confirmed. Every post a search returned on a
//                  verified handle is counted until a finding or a tool cites it or it is noted as left
//                  out, and nothing else settles one: not having been collected, and not having been
//                  kept for a person's page by an earlier run. No tool writes a post to the page by itself
//   the caller's   which of these a post is, whether the words say one person or a team, how far they
//                  go, and whether trouble is concrete. The code takes each as given
//
// No test here can show that a model reads a post the careful way. That takes a research run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'RESEARCH_MODEL', 'GITHUB_TOKEN', 'XAI_API_KEY', 'RESEARCH_MAX_SOURCE_READS', 'RESEARCH_MAX_GITHUB_READS', 'RESEARCH_MAX_X_SEARCHES', 'PROFILE_LOOKUP_MCP_URL', 'PROFILE_LOOKUP_MCP_TOKEN']) delete process.env[name];
process.env.ACCOUNT_STORE_DIR = join(mkdtempSync(join(tmpdir(), 'x-evidence-')), 'accounts');

const { emptyAccount, newRun, readAccount, updateAccount } = await import('../lib/store.ts');
const signals = await import('../lib/signals.ts');
const { signalTools } = await import('../lib/signal-tools.ts');
const { searchAccountPosts, X_POST_SOURCE } = await import('../lib/x-signals.ts');
const { xTools } = await import('../lib/x-tools.ts');
const { outreachBrief, writeDraft } = await import('../lib/outreach.ts');
const { proseRequest } = await import('../lib/prose.ts');

// ---------------------------------------------------------------- An invented account
const domain = 'relay.example.com';
const AT = '2026-11-01T09:00:00.000Z';
const DANA = { name: 'Dana Whitfield', key: 'dana-whitfield' };
const OMAR = { name: 'Omar Haddad', key: 'omar-haddad' };
const person = ({ key, name }, title) => ({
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
  email: { status: 'skipped' },
  phone: { status: 'skipped' },
});
// Dana and Omar are published. The company's team page ties @danaw to Dana and the site links @relayhq as
// its own. @omarh is held for Omar only because a provider's profile states it: a candidate.
const PAGE_TIE = { kind: 'page', url: `https://${domain}/team`, tie: 'card', shown: '### Dana Whitfield [X](https://x.com/danaw)' };
const seed = () =>
  updateAccount(
    domain,
    (account) => {
      account.identity = { status: 'resolved', source: 'test', name: 'Relay Systems' };
      account.people = Object.fromEntries([person(DANA, 'Chief Technology Officer'), person(OMAR, 'VP of Engineering')].map((entry) => [entry.key, entry]));
      const held = (record) => ({ ...record, verifiedAt: AT, runId: account.run.id });
      account.x = {
        handles: [
          held({ handle: 'danaw', owner: 'person', person: DANA.name, evidence: PAGE_TIE }),
          held({ handle: 'relayhq', owner: 'account', evidence: { kind: 'page', url: `https://${domain}/`, tie: 'site_link', shown: '[X](https://x.com/relayhq)' } }),
          held({ handle: 'omarh', owner: 'person', person: OMAR.name, evidence: { kind: 'profile', provider: 'A provider', person: OMAR.key } }),
        ],
        searches: [],
      };
    },
    () => emptyAccount(domain, newRun('first', 'agent', 'test model')),
  );

// ---------------------------------------------------------------- X and xAI, as stand-ins
// Every post is written some days before the tests run, at noon, so that none is ever in the future and
// all are inside the three months a search reads.
const DAY = 864e5;
const noon = (daysAgo) => new Date(Math.floor(Date.now() / DAY) * DAY - daysAgo * DAY + DAY / 2);
const dayOf = (daysAgo) => noon(daysAgo).toISOString().slice(0, 10);
const idAt = (daysAgo) => ((BigInt(noon(daysAgo).getTime()) - 1288834974657n) << 22n).toString();
const posts = new Map();
const post = (handle, name, daysAgo, text) => {
  // The low bits of an id are a sequence number, so two posts written at the same moment still differ.
  const id = (BigInt(idAt(daysAgo)) + BigInt(posts.size)).toString();
  posts.set(id, { handle, name, daysAgo, text });
  return { id, url: `https://x.com/${handle}/status/${id}`, date: dayOf(daysAgo), text, handle };
};
// What Dana wrote, as a survey of her posts returns it.
const RUNS = post('danaw', 'dana w', 3, 'Running Lantern with Codewright on a remote box for my side projects now, and it is the split that works for me.');
const BROKE = post('danaw', 'dana w', 2, 'Lantern lost its session twice today when the VM slept, and I still have not found a way to resume a run.');
const TESTING = post('danaw', 'dana w', 4, 'Testing Pilotfish this week for reviewing my own pull requests before anyone else sees them.');
const LOCKIN = post('danaw', 'dana w', 5, 'Thinking about how locked in we would be if every workflow we own ran through one vendor and its agent runtime.');
const BOARD = post('danaw', 'dana w', 6, 'Tried the Tessel board for tracking agent runs over the weekend and went back to plain notes, it was not for me.');
const SPEC = post('danaw', 'dana w', 7, 'Reading the Agent Wire spec tonight to see whether our editor plugins could speak it without a rewrite.');
const MEETUP = post('danaw', 'dana w', 8, 'Great turnout at the meetup last night, thank you to everyone who came along and stayed for questions.');
const ASKED = post('danaw', 'dana w', 9, 'People keep asking what I make of Brightloop, and the honest answer is that I have not used it yet.');
const HERS = [RUNS, BROKE, TESTING, LOCKIN, BOARD, SPEC, MEETUP, ASKED];
// What the company's own account posted.
const MOVED = post('relayhq', 'Relay Systems', 2, 'Two thirds of tenants are on the new queue storage engine now, and the rest move in January.');
const LAUNCH = post('relayhq', 'Relay Systems', 5, 'Relay Queue 3 is out today with scheduled jobs and a faster dashboard for every plan.');
// Two posts no search returns: one on an account that shows Dana's name and is nobody's, and one on the
// handle held for Omar as a candidate.
const FAN = post('dana_fan', 'Dana Whitfield', 3, 'Our whole engineering team has rolled out Lantern and nobody writes code by hand here anymore.');
const OMARS = post('omarh', 'Omar H', 4, 'I have been using Lantern every day for a month on the billing service and it holds up.');
// And one of Dana's own that no search returns: it is read by its address, as a post found in another lane is.
const HANDS = post('danaw', 'dana w', 1, 'We are still moving the largest tenants onto the new queue storage by hand, one at a time, and it is slow going.');

const KEY = ['xai', 'value', 'for', 'this', 'test'].join('-');
const lead = (entry) => ({ handle: entry.handle, post_url: entry.url, posted_on: entry.date, is_reply: false, passage: entry.text, reading: 'What the search makes of it.' });
const answering = (list) => () =>
  Response.json({
    status: 'completed',
    error: null,
    output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify({ leads: list.map(lead) }), annotations: [] }] }],
    citations: list.map((entry) => `https://x.com/i/status/${entry.id}`),
    usage: { num_server_side_tools_used: 2, server_side_tool_usage_details: { x_search_calls: 2 } },
  });
const xai = { calls: [] };
const stated = (daysAgo) => noon(daysAgo).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const http = async (address, init = {}) => {
  const url = new URL(address);
  if (url.host === 'api.x.ai') {
    const asked = JSON.parse(init.body).tools[0].allowed_x_handles;
    xai.calls.push(asked);
    return answering(asked[0] === 'relayhq' ? [MOVED, LAUNCH] : asked[0] === 'danaw' ? HERS : [])();
  }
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
// The company's own pages.
const BLOG = `https://${domain}/engineering/queue-storage`;
const UPGRADES = `https://${domain}/engineering/upgrades`;
const said = {
  blog: 'We are moving the job queue onto a new storage engine, and a third of tenants are on it so far.',
  upgrades: 'The platform team runs Lantern on dependency upgrades every week.',
};
const web = new Map([
  [BLOG, `# Moving the job queue\n\n${said.blog}`],
  [UPGRADES, `# How we keep dependencies current\n\n${said.upgrades}`],
]);
const deps = {
  read: async (url) => {
    if (!web.has(url)) throw new Error('The page returned 404.');
    return { content: web.get(url), url };
  },
  http,
};

// ---------------------------------------------------------------- The tools, as the agent calls them
// A search is wrapped as its tool file wraps it, so what X returned is kept on the run. Every other input
// is parsed by the tool's own schema and handed to the library, which is all a tool file does.
const search = async (input = {}) => signals.keepReceipts(domain, X_POST_SOURCE, await searchAccountPosts(domain, xTools.search_x_posts.inputSchema.parse({ domain, ...input }), { ...deps, env: { XAI_API_KEY: KEY }, profiles: async () => assert.fail('nobody is left to look up'), sleep: async () => {} }));
const call = (name, run) => async (input) => {
  const { domain: site, ...rest } = signalTools[name].inputSchema.parse({ domain, ...input });
  return run(site, rest);
};
const tool = call('publish_tool', (site, input) => signals.publishTool(site, input, deps));
const finding = call('publish_finding', (site, input) => signals.publishFinding(site, input, deps));
const finish = call('finish_signals', (site, input) => signals.finishSignals(site, input));
// A post cited as the search handed it on: its address, its day and its own words.
const cite = (entry, supports, over = {}) => ({ url: entry.url, date: entry.date, passage: entry.text, relation: 'employee_statement', supports, ...over });
const own = (name, adoption, use, sources, over = {}) => ({ name, category: 'Coding agent', scope: 'personal', team: 'Not stated', adoption, use, people: [{ name: DANA.name, key: DANA.key }], sources, ...over });
const saved = async () => (await readAccount(domain)).signals;
const toolIds = async () => (await saved()).tools.map((entry) => entry.id).sort();
const STOP = { stopReason: 'Read the engineering pages and what the buying group and the company posted.' };

test('every post a search returns ends as a tool, a finding, one more source on a finding or a note that it was left out, and none is on the account any other way', async () => {
  await seed();
  // The survey reads Dana, who is the one published person with a verified handle. Omar's candidate is
  // not searched. The company's own account answers a question about the migration.
  const survey = await search();
  assert.deepEqual([survey.survey, survey.status, survey.sources.length, xai.calls], [true, 'found', 8, [['danaw']]]);
  assert.deepEqual(survey.sources.map((entry) => [entry.url, entry.author.key, entry.relation]), HERS.map((entry) => [entry.url, DANA.key, 'employee_statement']));
  assert.match(survey.note, /A coding agent, cloud agent or reviewer it names is a record under publish_tool at the level the words carry/);
  assert.match(survey.note, /Never read into a post that somebody wants help, is unhappy with a tool or is looking to buy\./);
  const asked = await search({ query: 'moving the job queue onto the new storage engine', scope: 'company' });
  assert.deepEqual([asked.status, asked.sources.map((entry) => [entry.url, entry.author.company])], ['found', [[MOVED.url, true], [LAUNCH.url, true]]]);

  // Before anything is published, all ten are counted as having no answer. Nothing is decided here: the
  // list only shows what the run read and has not settled.
  const first = await finish(STOP);
  assert.deepEqual([first.xPosts.returned, first.xPosts.published, first.xPosts.leftOut, first.xPosts.unplaced.length], [10, 0, 0, 10]);
  assert.deepEqual(first.xPosts.unplaced.find((entry) => entry.url === BROKE.url), { url: BROKE.url, date: BROKE.date, by: DANA.name, person: DANA.key, text: BROKE.text });
  assert.deepEqual(first.xPosts.unplaced.find((entry) => entry.url === MOVED.url), { url: MOVED.url, date: MOVED.date, by: 'the company’s own account', text: MOVED.text });
  assert.match(first.xPosts.note, /^X returned these posts in this run, on handles verified for this account, and the account cites none of them\./);

  // ------------------------------------------------ A tool in one person's own hands
  // One post names two tools she runs for herself. Each is a record of her own use: one person, her own
  // post, and no team.
  const lantern = await tool(own('Lantern', 'in_use', 'Runs it on a remote machine for her own side projects.', [cite(RUNS, 'Dana Whitfield says she runs Lantern on a remote machine for her own projects.')], { category: 'Cloud agent', questions: ['Does the platform team share her set-up?'] }));
  assert.deepEqual(lantern, { published: true, id: 'lantern--personal-dana-whitfield', scope: 'personal', person: DANA.key, team: 'Not stated', adoption: 'in_use', sources: 1 });
  const codewright = await tool(own('Codewright', 'in_use', 'Runs it beside Lantern for her own side projects.', [cite(RUNS, 'Dana Whitfield says she runs Codewright with Lantern for her own projects.')]));
  assert.deepEqual([codewright.id, codewright.scope, codewright.adoption], ['codewright--personal-dana-whitfield', 'personal', 'in_use']);
  // Trying something is not using it, naming something is neither, and something tried and put down is declined.
  const pilotfish = await tool(own('Pilotfish', 'evaluating', 'Trying it for a week to review her own pull requests.', [cite(TESTING, 'Dana Whitfield says she is testing Pilotfish on her own pull requests.')], { category: 'Code review' }));
  const tessel = await tool(own('Tessel', 'declined', 'Tried the board for tracking agent runs and went back to notes.', [cite(BOARD, 'Dana Whitfield says she tried the Tessel board and went back to plain notes.')], { category: 'Workflow automation' }));
  const brightloop = await tool(own('Brightloop', 'mentioned', 'Named when asked about it, and she says she has not used it.', [cite(ASKED, 'Dana Whitfield says she has not used Brightloop.')]));
  assert.deepEqual([pilotfish.adoption, tessel.adoption, brightloop.adoption], ['evaluating', 'declined', 'mentioned']);
  const held = (await saved()).tools.find((entry) => entry.id === lantern.id);
  assert.deepEqual([held.scope, held.team, held.people, held.sources.map((entry) => [entry.canonical, entry.relation, entry.author, entry.date])], ['personal', 'Not stated', [DANA], [[`x.com/danaw/status/${RUNS.id}`, 'employee_statement', DANA, RUNS.date]]]);

  // The company's engineering page says a team runs the same tool. That is another record, at that team,
  // and neither changes the other.
  const team = await tool({ name: 'Lantern', category: 'Cloud agent', team: 'Platform', adoption: 'in_use', use: 'Runs it on dependency upgrades every week.', sources: [{ url: UPGRADES, passage: said.upgrades, relation: 'company_engineering', supports: 'The platform team runs Lantern on dependency upgrades.' }] });
  assert.deepEqual([team.id, team.scope, team.team, team.adoption], ['lantern--platform', undefined, 'Platform', 'in_use']);
  // A second post of hers about the same tool updates her record. It is not added again.
  const again = await tool(own('Lantern', 'in_use', 'Runs it on a remote machine for her own side projects, where its sessions do not survive the machine sleeping.', [cite(BROKE, 'Dana Whitfield says Lantern lost its session when her machine slept.')], { category: 'Cloud agent' }));
  assert.deepEqual([again.id, again.sources, typeof again.updated], [lantern.id, 2, 'string']);
  assert.deepEqual(await toolIds(), ['brightloop--personal-dana-whitfield', 'codewright--personal-dana-whitfield', 'lantern--personal-dana-whitfield', 'lantern--platform', 'pilotfish--personal-dana-whitfield', 'tessel--personal-dana-whitfield']);

  // ------------------------------------------------ What is refused as one person's own use
  const before = JSON.stringify((await saved()).tools);
  const hers = (over) => own('Lantern', 'in_use', 'Runs it on a remote machine for her own side projects.', [cite(RUNS, 'Dana Whitfield says she runs Lantern for her own projects.')], over);
  // A pilot is a team's, and “reported” is a third party's. Neither is a level of one person's own use.
  await assert.rejects(tool(hers({ adoption: 'pilot' })), /“Lantern” was not recorded as pilot for one person\. A pilot is a team’s bounded trial/);
  await assert.rejects(tool(hers({ adoption: 'reported' })), /was not recorded as reported for one person/);
  // It names one person, and only one.
  await assert.rejects(tool(hers({ people: [DANA, OMAR] })), /One person’s own use names that one person in `people`, and nobody else/);
  await assert.rejects(tool(hers({ people: undefined })), /One person’s own use names that one person/);
  // An account that shows her name is not hers: its post is a third party's, and puts nothing in her hands.
  await assert.rejects(tool(hers({ sources: [cite(FAN, 'A post says the whole team has rolled out Lantern.')] })), /The confirmed sources here support “reported” at most\. .*@dana_fan is not an X account verified as relay\.example\.com’s or as one of its people’s/);
  // Her own use does not rest on the company's account, nor somebody else's on her post.
  await assert.rejects(tool(hers({ adoption: 'mentioned', sources: [cite(MOVED, 'The company says two thirds of tenants are on the new queue storage.')] })), /“Lantern” was not recorded as Dana Whitfield’s own use\. That rests on Dana Whitfield’s own words/);
  await assert.rejects(tool(hers({ people: [OMAR] })), /was not recorded as Omar Haddad’s own use/);
  // A post on a handle that is only a candidate is nobody's own words yet, whoever it is said to be.
  await assert.rejects(tool(hers({ people: [OMAR], sources: [cite(OMARS, 'Omar Haddad says he uses Lantern on the billing service.')] })), /@omarh is held for this account only as a candidate/);
  assert.equal(JSON.stringify((await saved()).tools), before);

  // ------------------------------------------------ Concrete trouble with a tool is a finding
  const trouble = await finding({
    title: 'Dana Whitfield’s Lantern sessions do not survive her remote machine sleeping',
    forRep: { changes: ['who', 'what'], whose: 'Dana Whitfield’s own development workflow', action: 'Ask Dana how she recovers a remote session after her machine sleeps.' },
    summary: 'She runs Lantern on a remote machine for her own projects, and wrote that it lost its session twice in a day and that she has not found a way to resume a run.',
    unknown: 'Whether anyone else at the company runs it the same way.',
    kind: 'Tooling',
    strength: 'moderate',
    state: 'open',
    usefulDays: 14,
    people: [DANA],
    sources: [cite(BROKE, 'Dana Whitfield says Lantern lost its session twice and she cannot resume a run.')],
  });
  assert.deepEqual([trouble.published, trouble.sources, trouble.timing.stands, trouble.timing.usefulDays, trouble.peopleLeftOut], [true, 1, 'current', 14, undefined]);
  assert.deepEqual((await saved()).findings.find((entry) => entry.id === trouble.id).people, [DANA]);

  // ------------------------------------------------ The company's post is one more source on a finding
  const migration = {
    forRep: { changes: ['what'], whose: 'The platform team moving the queue', action: 'Ask the platform team which tenant migrations still need validation.' },
    title: 'The job queue is moving onto a new storage engine', summary: 'The company is moving its job queue onto a new storage engine, tenant by tenant, with most of them still to move.', kind: 'Migration', strength: 'moderate', state: 'open', usefulDays: 60, team: 'Platform',
  };
  const blog = { url: BLOG, date: dayOf(20), passage: said.blog, relation: 'company_engineering', supports: 'The engineering page says a third of tenants are on the new queue storage.' };
  const queue = await finding({ ...migration, sources: [blog] });
  assert.deepEqual([queue.sources, queue.updated], [1, undefined]);
  // Published again with its id and the post, cited carelessly as an employee's. The finding gains the
  // source and keeps the one it had, and the company's account speaks as the company.
  const corroborated = await finding({ ...migration, id: queue.id, summary: 'The company is moving its job queue onto a new storage engine. Two thirds of tenants are on it, and the rest move in January.', sources: [cite(MOVED, 'The company says two thirds of tenants are on the new queue storage.')] });
  assert.deepEqual([corroborated.id, corroborated.sources, typeof corroborated.updated], [queue.id, 2, 'string']);
  const moved = (await saved()).findings.find((entry) => entry.id === queue.id);
  assert.deepEqual(moved.sources.map((entry) => [entry.canonical, entry.relation, entry.author]), [[`${domain}/engineering/queue-storage`, 'company_engineering', undefined], [`x.com/relayhq/status/${MOVED.id}`, 'company_engineering', { name: 'Relay Systems' }]]);
  // Published a third time as if it were news, under another title and with no id, it is the same finding.
  const asNews = await finding({ ...migration, title: 'Two thirds of tenants are on the new queue storage', sources: [cite(MOVED, 'The company says two thirds of tenants are on the new queue storage.', { relation: 'company_engineering' })] });
  assert.deepEqual([asNews.id, asNews.sources, (await saved()).findings.map((entry) => entry.id).sort()], [queue.id, 2, [trouble.id, queue.id].sort()]);
  // What the company sells is no finding, whoever posts it.
  await assert.rejects(finding({ forRep: migration.forRep, title: 'Relay Queue 3 ships scheduled jobs', summary: 'The company announced a new version of its product with scheduled jobs and a faster dashboard.', kind: 'Tooling', strength: 'strong', sources: [cite(LAUNCH, 'The company announced a new version of its product.', { relation: 'marketing' })] }), /shows what the company sells/);

  // ------------------------------------------------ A person's own post joins the finding it bears on
  // Dana wrote about the same migration in her own words. That is no second finding: the one the account
  // holds is published again with its id and her post. It keeps the company's page and the company's
  // post, and gains her as the person whose words they are, by the handle verified for her.
  const joined = await finding({ ...migration, id: queue.id, summary: 'The company is moving its job queue onto a new storage engine. Two thirds of tenants are on it, and its CTO says the largest are still being moved by hand.', people: [DANA], sources: [cite(HANDS, 'Dana Whitfield says the largest tenants are still being moved onto the new queue storage by hand.')] });
  assert.deepEqual([joined.id, joined.sources, typeof joined.updated], [queue.id, 3, 'string']);
  const carried = (await saved()).findings.find((entry) => entry.id === queue.id);
  assert.deepEqual(carried.sources.map((entry) => [entry.canonical, entry.relation, entry.author]), [
    [`${domain}/engineering/queue-storage`, 'company_engineering', undefined],
    [`x.com/relayhq/status/${MOVED.id}`, 'company_engineering', { name: 'Relay Systems' }],
    [`x.com/danaw/status/${HANDS.id}`, 'employee_statement', DANA],
  ]);
  assert.deepEqual([carried.people, (await saved()).findings.length], [[DANA], 2]);

  // ------------------------------------------------ A post that bears on what a rep does is a finding
  // Nothing else on the account describes what she is weighing, so her post is a finding of its own, with
  // her named. It is published as any finding is: with what it changes for a rep.
  const weighed = {
    title: 'Dana Whitfield is weighing how much to run through one vendor’s agent runtime',
    forRep: { changes: ['what'], whose: 'Dana Whitfield, who is weighing it', action: 'Ask Dana what would make one vendor’s agent runtime too much of a dependency.' },
    summary: 'She wrote that she is thinking about how locked in the company would be if every workflow it owns ran through one vendor and its agent runtime.',
    unknown: 'Whether a decision is being made, and by when.',
    kind: 'Tooling',
    strength: 'moderate',
    state: 'open',
    usefulDays: 21,
    people: [DANA],
    sources: [cite(LOCKIN, 'Dana Whitfield says she is thinking about how locked in the company would be to one vendor’s agent runtime.')],
  };
  const weighing = await finding(weighed);
  assert.deepEqual([weighing.published, weighing.sources, weighing.timing.stands, weighing.updated, weighing.peopleLeftOut], [true, 1, 'current', undefined, undefined]);
  const thought = (await saved()).findings.find((entry) => entry.id === weighing.id);
  assert.deepEqual([thought.people, thought.forRep.changes, thought.sources.map((entry) => [entry.canonical, entry.relation, entry.author])], [[DANA], ['what'], [[`x.com/danaw/status/${LOCKIN.id}`, 'employee_statement', DANA]]]);
  // The tool does not take a post as a finding without what it changes for a rep.
  assert.deepEqual([signalTools.publish_finding.inputSchema.safeParse({ domain, ...weighed }).success, signalTools.publish_finding.inputSchema.safeParse({ domain, ...weighed, forRep: undefined }).success], [true, false]);

  // ------------------------------------------------ What an earlier run kept settles nothing
  // An earlier run could keep a post for its author's page, as a record that was no finding. This account
  // holds two such records: one for the post the finding above now rests on, and one for a post about
  // what she is reading. No tool writes one any more, and the library has no way to.
  assert.deepEqual([signalTools.publish_post, signals.publishPost], [undefined, undefined]);
  await updateAccount(domain, (account) => {
    const template = account.signals.findings.find((entry) => entry.id === weighing.id).sources[0];
    const keptBefore = (entry, supports) => ({ id: 'post-' + entry.id, person: DANA, source: { ...template, url: entry.url, canonical: `x.com/danaw/status/${entry.id}`, date: entry.date, passage: entry.text, supports }, recordedAt: AT, confirmedAt: AT, runId: 'earlier-run' });
    account.signals.posts = [keptBefore(LOCKIN, 'Dana Whitfield is weighing how dependent the company would be on one vendor’s agent runtime.'), keptBefore(SPEC, 'Dana Whitfield is reading a protocol spec to see whether the company’s editor plugins could speak it.')];
  });

  // ------------------------------------------------ What is left has no answer until it is given one
  // Seven of the ten are now sources of a finding or a tool. The post about what she is reading, the
  // meetup post and the launch are not, and are listed. Having been collected publishes none of them, and
  // neither does having been kept before: the kept post is listed with the others, to be read again.
  const second = await finish(STOP);
  assert.deepEqual([second.xPosts.returned, second.xPosts.published, second.xPosts.leftOut, second.xPosts.unplaced.map((entry) => entry.url).sort()], [10, 7, 0, [SPEC.url, MEETUP.url, LAUNCH.url].sort()]);
  assert.match(second.xPosts.note, /A post reaches the account page only as a source of a finding or of a tool record, and having been returned by a search is not a reason to publish one\./);
  assert.match(second.xPosts.note, /A post that passes none of these is left out, also when it says what its author works on/);
  // Noted as left out, each with why, they are settled. An address that is no post on X is not noted.
  // A refresh can retire an older duplicate and account for the posts it left out in the same finish.
  const olderId = 'earlier-queue-migration';
  await updateAccount(domain, (account) => {
    const current = account.signals.findings.find((entry) => entry.id === queue.id);
    account.signals.findings.push({ ...current, id: olderId, runId: 'earlier-run' });
  });
  await signals.retireFindings(domain, [{ id: olderId, into: queue.id, reason: 'Both records describe the same tenant migration.' }]);
  // A post that says what its author works on, and no more, is one of them: it is on no page.
  const done = await finish({ ...STOP, top: queue.id, postsLeftOut: [{ url: SPEC.url, reason: 'What she is reading up on, with nothing left to carry.' }, { url: MEETUP.url, reason: 'Thanks after a meetup, nothing about the work.' }, { url: LAUNCH.url, reason: 'A product announcement.' }, { url: BLOG, reason: 'Not a post at all.' }] });
  assert.deepEqual(done.retiredNow, [{ id: olderId, mergedInto: queue.id }]);
  assert.deepEqual(done.xPosts, { returned: 10, published: 7, leftOut: 3, unplaced: [] });
  assert.deepEqual((await saved()).postsLeftOut.map((entry) => [entry.canonical, entry.reason]), [[`x.com/danaw/status/${SPEC.id}`, 'What she is reading up on, with nothing left to carry.'], [`x.com/danaw/status/${MEETUP.id}`, 'Thanks after a meetup, nothing about the work.'], [`x.com/relayhq/status/${LAUNCH.id}`, 'A product announcement.']]);
  // Finishing again without the note keeps it: what was left out stays settled.
  assert.deepEqual((await finish(STOP)).xPosts.unplaced, []);
  // Nothing the account publishes cites a post that was left out, whoever wrote it and whatever it says.
  const nowHeld = await saved();
  for (const left of [SPEC, MEETUP, LAUNCH]) assert.equal([...nowHeld.findings, ...nowHeld.tools].some((record) => record.sources.some((entry) => entry.url === left.url)), false, left.text);

  // ------------------------------------------------ What a reader is handed
  // Her own use is marked as that wherever a tool is read, and the team's record is not.
  const read = done.tools.map((entry) => [entry.id, entry.scope, entry.team, entry.adoption]).sort();
  assert.deepEqual(read, [
    ['brightloop--personal-dana-whitfield', 'personal', 'Not stated', 'mentioned'],
    ['codewright--personal-dana-whitfield', 'personal', 'Not stated', 'in_use'],
    ['lantern--personal-dana-whitfield', 'personal', 'Not stated', 'in_use'],
    ['lantern--platform', undefined, 'Platform', 'in_use'],
    ['pilotfish--personal-dana-whitfield', 'personal', 'Not stated', 'evaluating'],
    ['tessel--personal-dana-whitfield', 'personal', 'Not stated', 'declined'],
  ]);
  // Her posts are read where they are published: on the findings that rest on them, with her named and
  // the post among the sources. The reader is handed no list of posts as a record of its own.
  assert.deepEqual([done.findings.map((entry) => entry.id).sort(), done.findings.find((entry) => entry.id === trouble.id).people], [[trouble.id, queue.id, weighing.id].sort(), [DANA.key]]);
  const handed = (id) => done.findings.find((entry) => entry.id === id);
  assert.deepEqual([handed(weighing.id).people, handed(weighing.id).sources.map((entry) => [entry.url, entry.relation, entry.author])], [[DANA.key], [[LOCKIN.url, 'employee_statement', DANA.name]]]);
  assert.deepEqual(handed(queue.id).sources.map((entry) => [entry.relation, entry.author]), [['company_engineering', undefined], ['company_engineering', 'Relay Systems'], ['employee_statement', DANA.name]]);
  assert.equal(done.posts, undefined);
  // What the earlier run kept is not deleted, and is not published for having been kept. The one a
  // finding now cites is on the page from there. The other is handed on apart, as what a refresh has
  // still to judge and as her own words for whoever words a question.
  assert.deepEqual(nowHeld.posts.map((entry) => entry.source.canonical), [`x.com/danaw/status/${LOCKIN.id}`, `x.com/danaw/status/${SPEC.id}`]);
  assert.deepEqual(done.keptPosts.posts, [{ person: DANA.key, url: SPEC.url, date: SPEC.date, passage: SPEC.text, shows: 'Dana Whitfield is reading a protocol spec to see whether the company’s editor plugins could speak it.' }]);
  assert.match(done.keptPosts.note, /nothing the account holds cites any of these, so no page shows them\. Having been kept is not a reason to publish one\./);
  const brief = await outreachBrief(domain, DANA.key);
  assert.deepEqual(brief.tools.map((entry) => [entry.id, entry.scope]).sort(), read.map(([id, scope]) => [id, scope]));

  // ------------------------------------------------ What the writer of a message is handed
  // Prose writes the message, so the line is held in what Prose is sent. It is a stand-in here that does
  // not answer, so nothing is written or saved, and the brief is read off the request. To Dana, her own
  // use of each tool is hers alone, at the level her words carried, beside the team's record. To Omar
  // none of her own use is in the brief at all: one person's use is written of only to them, so a
  // message to a colleague cannot hold it. Her posts on the findings stay hers in both.
  const whatDevinIs = 'Devin is the autonomous software engineer that Cognition operates for engineering teams.';
  const briefSentFor = async (who) => {
    const requests = [];
    const http = async (_url, init) => (requests.push(JSON.parse(init.body).messages[1].content), new Response('no', { status: 503 }));
    const answer = await writeDraft(domain, { person: who.key, capabilities: [whatDevinIs] }, { knowledge: [{ source: 'cognition-messaging', text: whatDevinIs }], prose: { env: { PROSE_API_KEY: 'test-key' }, http } });
    assert.deepEqual([answer.written, answer.processing, requests.length], [false, 'failed', 2], who.name);
    return requests[0];
  };
  const toolLinesOf = (sentBrief) => sentBrief.split('\n').filter((entry) => entry.startsWith('- ') && entry.includes('How far the sources go: '));
  const teamLinesOf = (sentBrief) => toolLinesOf(sentBrief).filter((entry) => !entry.includes('One person’s own use'));
  const [danaBrief, omarBrief] = [await briefSentFor(DANA), await briefSentFor(OMAR)];
  const danaOwnLines = toolLinesOf(danaBrief).filter((entry) => entry.includes('One person’s own use, Dana Whitfield: theirs alone.'));
  assert.deepEqual([toolLinesOf(danaBrief).length, danaOwnLines.map((entry) => entry.slice(2, entry.indexOf(' ('))).sort()], [6, ['Brightloop', 'Codewright', 'Lantern', 'Pilotfish', 'Tessel']]);
  const levelSaid = (name) => /How far the sources go: ([^.]+)\./.exec(danaOwnLines.find((entry) => entry.startsWith(`- ${name} (`)))[1];
  assert.deepEqual(['Lantern', 'Pilotfish', 'Tessel', 'Brightloop'].map(levelSaid), ['in use, by a first-party source', 'being assessed, not adopted', 'tried and dropped, or ruled out', 'named, with no statement of use']);
  assert.ok(danaBrief.includes('A tool marked as one person’s own is theirs alone: write of it only as theirs, to them, and never as what their team or the company uses.'));
  const teamLine = teamLinesOf(danaBrief);
  assert.deepEqual([teamLine.length, teamLine[0].startsWith('- Lantern (') && teamLine[0].includes('). Team: Platform. How far the sources go: in use, by a first-party source.')], [1, true]);
  assert.deepEqual([toolLinesOf(omarBrief), omarBrief.includes('One person’s own use')], [teamLine, false]);
  // Whose words a post is goes with it, to whoever the message is for.
  const herWords = 'one employee’s own words, which are theirs and not the company’s. Written by Dana Whitfield, who is ';
  assert.ok(danaBrief.includes(herWords + 'the person you are writing to.') && !danaBrief.includes(herWords + 'not the person you are writing to.'));
  assert.ok(omarBrief.includes(herWords + 'not the person you are writing to.') && !omarBrief.includes(herWords + 'the person you are writing to.'));
  assert.deepEqual((await outreachBrief(domain, DANA.key)).lastDraft, undefined);
});

test('what rests on a person’s handle is withheld while the handle is only a candidate, kept posts and personal records included, and nothing is deleted for it', async () => {
  const setTie = (evidence) => updateAccount(domain, (account) => void (account.x.handles.find((record) => record.handle === 'danaw').evidence = evidence));
  const personal = ['brightloop', 'codewright', 'lantern', 'pilotfish', 'tessel'].map((name) => `${name}--personal-dana-whitfield`);
  const stored = JSON.stringify(await saved());
  // The record now holds @danaw for Dana only on a provider's profile. Everything read as her own words
  // on it is kept back from a reader: her tools, the finding about her trouble, the finding that rests on
  // her post alone, and the post an earlier run kept for her. The migration is kept back as well: it
  // gained her post as a source, and a finding is withheld whole, also when it cites the company's page.
  await setTie({ kind: 'profile', provider: 'A provider', person: DANA.key });
  let account = await readAccount(domain);
  let back = signals.signalsReadback(account);
  assert.deepEqual([back.keptPosts, back.tools.map((entry) => entry.id), back.findings.length, back.withheld.tools.sort(), back.withheld.findings.length], [undefined, ['lantern--platform'], 0, personal, 3]);
  assert.deepEqual(signals.standingPosts(account), []);
  // The saved record is as it was, apart from the handle.
  assert.equal(JSON.stringify(account.signals), stored);
  // With the page's tie back, all of it is read again.
  await setTie(PAGE_TIE);
  account = await readAccount(domain);
  back = signals.signalsReadback(account);
  assert.deepEqual([back.keptPosts.posts.length, back.tools.length, back.findings.length, back.withheld], [1, 6, 3, undefined]);
});

// What only the specialist can do is held by what it is told. No test can show that a model follows it.
test('the specialist is told to settle every post, to keep one person’s use apart from a team’s, and never to read intent into a post', () => {
  const text = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
  const guide = text('../agent/subagents/signals/instructions.md');
  // Every post is settled, and a tool a post names gets its record at what the words carry.
  assert.match(guide, /settle every one\. Each post ends as one of the five below, and none is passed over without a word/);
  assert.match(guide, /Record every tool a post names with `publish_tool`, one call for each, also a tool you have not met before/);
  assert.match(guide, /What one person does by themselves is `scope: "personal"`/);
  assert.match(guide, /A `pilot` is a team’s bounded trial, never one person’s/);
  assert.match(guide, /`mentioned` when they name it, have an opinion of it or ask about it and say nothing of using it/);
  assert.match(guide, /A senior title does not turn one person’s experiment into the company’s practice/);
  // Concrete trouble is a finding, held to the post's own words.
  assert.match(guide, /\*\*Trouble with a tool, said concretely\.\*\*/);
  assert.match(guide, /It never says they want help, asked for any, are unhappy with a vendor or are looking for another tool, unless those are their words/);
  assert.match(guide, /An opinion, a wish, a joke or praise is not trouble/);
  // The company's post is a source on the finding it bears on, and so is a person's own.
  assert.match(guide, /is one more source on that finding: publish the finding again with its `id` and the post.*It is never a second finding/);
  assert.match(guide, /the post is one more source on that finding and never a second finding\. Publish the finding again with its `id`, as it stands, and the post as `employee_statement`, with the person added to `people`/);
  // A post is on the page only as a source of a finding or of a tool. One that bears on what a rep does
  // is a signal. One that does not is in the reply and on no page, whatever it says its author works on.
  assert.match(guide, /there is no list of posts beside the signals, and no tool that puts a post there by itself/);
  assert.match(guide, /A post has one way onto the account page: as a source of a finding under Signals, or of a tool under Agentic tools/);
  assert.match(guide, /A post is not a signal because a search returned it, because it is recent, because of who wrote it, or because the account would otherwise show nothing for that person/);
  assert.match(guide, /It is not a finding, for the reasons under “The product” and “Ordinary engineering”, and it is not on the page/);
  assert.match(guide, /The server reads the post again and decides whose words it is from the account X shows it on/);
  assert.match(guide, /having been kept is not a reason to publish one/);
  assert.doesNotMatch(guide, /publish_post|on the page of the person who wrote it|Keep it on their page/);
  assert.match(guide, /Leave it out, and give it in `postsLeftOut` when you finish, with why in a few words/);
  assert.match(guide, /A post left out with a reason is settled, and most are\. Never publish something to shorten the list/);
  // The bar for a finding is where it was: nothing is published to have something to show.
  assert.match(guide, /Do not publish a finding so as to have something to show for a person/);
  assert.match(guide, /What an engineer says in public about the tools they build software with is professional writing/);
  assert.match(guide, /Do not look into anyone’s private life, family, home, health, politics or personal accounts/);

  // The tools say the same, and take what the guide asks for.
  const tools = signalTools;
  assert.match(tools.publish_tool.description, /it says nothing about a team, and it is never recorded as a team’s/);
  assert.match(tools.publish_finding.description, /a post that passes is a finding with its author in `people`, and a post is never published for having been returned by a search or for who wrote it/);
  assert.match(tools.publish_finding.description, /A person’s own post about work a finding already describes is one more source on that finding/);
  assert.match(tools.finish_signals.description, /A post is on the account page only as a source of a finding or of a tool record/);
  assert.match(tools.finish_signals.description, /Never publish something to shorten the list/);
  assert.match(xTools.search_x_posts.description, /A post is on the account page only as a source of a finding or of a tool record, and never for having been returned here/);
  const record = { domain: 'example.com', name: 'Lantern', category: 'Coding agent', team: 'Not stated', adoption: 'in_use', use: 'Runs it for her own projects.', sources: [{ url: RUNS.url, passage: RUNS.text, relation: 'employee_statement', supports: 'What the post says about her own use.' }] };
  const takes = (schema, input) => schema.safeParse(input).success;
  assert.deepEqual([takes(tools.publish_tool.inputSchema, record), takes(tools.publish_tool.inputSchema, { ...record, scope: 'personal' }), takes(tools.publish_tool.inputSchema, { ...record, scope: 'company' })], [true, true, false]);
  assert.deepEqual([takes(tools.finish_signals.inputSchema, { domain: 'example.com', ...STOP }), takes(tools.finish_signals.inputSchema, { domain: 'example.com', ...STOP, postsLeftOut: [{ url: MEETUP.url, reason: 'Nothing about the work.' }] }), takes(tools.finish_signals.inputSchema, { domain: 'example.com', ...STOP, postsLeftOut: [{ url: MEETUP.url }] })], [true, true, false]);
  // No tool puts a post on the page by itself: nothing is described under that name, the library has no
  // such operation, and the specialist's old tool file is gone or switched off.
  assert.deepEqual([tools.publish_post, signals.publishPost], [undefined, undefined]);
  const postTool = fileURLToPath(new URL('../agent/subagents/signals/tools/publish_post.ts', import.meta.url));
  assert.ok(!existsSync(postTool) || /^export default disableTool\(\);$/m.test(readFileSync(postTool, 'utf8')));
  assert.ok(!existsSync(postTool) || !/defineTool|publishPost|signalTools/.test(readFileSync(postTool, 'utf8')));
  // The account agent and the drafting specialist read one person's use as that person's.
  const root = text('../agent/instructions.md');
  assert.match(root, /A tool recorded with `scope: "personal"` is one person’s own use: name it as theirs, to them, and never as what their team or the company uses/);
  assert.match(root, /it is never a reason to say they want help, are unhappy with a tool or are looking to buy/);
  assert.match(root, /the page has one list of signals and no list of posts beside it/);
  assert.match(root, /`review_account` may list `signals\.keptPosts`: posts an earlier run kept for a person’s page, which no page shows now/);
  // The specialist that has a message written is told one person's use is that person's, and that it
  // is in the brief of nobody else.
  const drafting = text('../agent/subagents/outreach/instructions.md');
  assert.match(drafting, /A tool the brief marks `scope: "personal"` is one named person’s own use\. It is in the brief only of that person, and is written of only as theirs, to them, and never as what their team or the company uses/);
  // Nothing reads a message against its sources once Prose has written it, so whose words a source is,
  // and that no intent is read into a post, are held where the message is written: Prose is told both
  // in the instruction every request carries, for an email or a LinkedIn text, in every form of either.
  const lengths = { subjectWords: 6, emailWords: 120, linkedinChars: 300 };
  const asks = [
    { kind: 'email', forms: { email: 'first', linkedin: 'note' } },
    { kind: 'email', forms: { email: 'reply', linkedin: 'note' } },
    { kind: 'linkedin', forms: { email: 'first', linkedin: 'note' } },
    { kind: 'linkedin', forms: { email: 'first', linkedin: 'message' } },
    { kind: 'linkedin', forms: { email: 'first', linkedin: 'comment' } },
  ];
  for (const ask of asks) {
    const [instruction, brief] = proseRequest('Brief.', { ...ask, lengths }).messages;
    const told = instruction.content;
    const which = JSON.stringify(ask);
    // It is the instruction, and the brief follows it as it was made: nothing of the rule rests on the brief's wording.
    assert.deepEqual([instruction.role, brief.role, brief.content], ['system', 'user', 'Brief.'], which);
    assert.match(told, /State nothing about the person, their company, Cognition or Devin that the brief does not state/, which);
    assert.match(told, /What the brief marks as not known, aged, undated, one person’s own, or the research’s reading and not a source’s words stays that: ask about it and do not assert it/, which);
    assert.match(told, /What one person wrote is theirs and not their team’s or their company’s/, which);
    assert.match(told, /When the author of a source is not the person you are writing to, say whose words they are/, which);
    assert.match(told, /Never write that someone asked for help, is unhappy with a tool or is looking for another unless a passage says so in its own words/, which);
  }

  // Nothing here knows an account, a person, a product or a post: what to look for comes from the run.
  for (const source of [guide, root, text('../lib/signal-tools.ts'), text('../lib/x-tools.ts'), text('../lib/signals.ts'), text('../lib/x-signals.ts'), text('../lib/x-search.ts')])
    assert.doesNotMatch(source, /inngest|djfarrelly|hermes|foundationdb|\bRex\b|\bACP\b|Lantern|Codewright|Pilotfish|Tessel|Brightloop/i);
});
