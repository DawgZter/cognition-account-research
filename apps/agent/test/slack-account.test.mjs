// An account in a Slack thread, against stand-ins: the store is a temporary folder, Slack is a recorder,
// and the account session is a function that notes what it was sent. Nothing here reaches Slack, a
// provider or a model. test/slack.test.mjs runs the same flow through Eve on loopback.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'ACCOUNT_PAGE_ORIGIN', 'RESEARCH_MAX_RUNS_PER_DAY', 'LAB_MOCK_PORT', 'SLACK_BOT_TOKEN']) delete process.env[name];
// A named model, so a run is admitted as the agent's and its card has a part for public signals. No test
// here runs a model: the account session is a stand-in.
Object.assign(process.env, { ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'slack-account-test-')), 'accounts'), DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'), RESEARCH_MODEL: 'anthropic:test-model' });

const store = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const { requestFor, researchKey, startResearch } = await import('../lib/research-start.ts');
const { ACTION, STALLED_MS, accountUrl, fingerprint, progress, proposal, report, shownDate, stalled } = await import('../lib/slack-report.ts');
const { confirmResearch, dismissOffer, domainsIn, followFor, openAccount, readThread, syncAccount, threadAccount, threadKey } = await import('../lib/slack-account.ts');
const { botCall, slackApiBase } = await import('../lib/slack-api.ts');

// The moment the tests run. A card sent through Slack is read on the real day, so what the fixtures hold
// is dated from it, and a record meant to be current is current whenever this file is run.
const NOW = Date.now();
const DAY = 864e5;
const day = (offset) => new Date(NOW + offset * DAY).toISOString().slice(0, 10);
// The finding's source is a week old and the finding was judged worth raising for 45 days after it. So it
// leads today and four weeks on, and three months on it has run out of days.
const SOURCE_DAY = day(-7);
const CITED = `<https://github.com/example/platform/issues/12|GitHub · ${shownDate(SOURCE_DAY)}>`;
const admit = (domain) => research.admitRun(domain, (kind) => store.newRun(kind, 'agent', 'test model'), 900_000);
const person = (first, last, title, role) => ({
  key: `${first}-${last}`.toLowerCase(),
  name: `${first} ${last}`,
  firstName: first,
  lastName: last,
  title,
  source: 'test',
  foundBy: [],
  evidence: { role: [], company: [], identity: [] },
  observedAt: store.now(),
  publishedAt: store.now(),
  buyingRole: { label: role, basis: 'title', rationale: 'From the title.' },
  email: { status: 'found', value: `${first.toLowerCase()}@work.example` },
  phone: { status: 'found', value: '+44 20 7946 0000' },
});
const finding = (runId, extra = {}) => ({
  id: 'sdk-migration',
  title: 'SDK migration <!channel> & more',
  summary: 'Eighteen services are still on SDK v2.',
  kind: 'migration',
  strength: 'strong',
  state: 'open',
  usefulDays: 45,
  people: [],
  // Two sources, so a card that cites more than the first one shows it.
  sources: [
    { url: 'https://github.com/example/platform/issues/12', canonical: 'github.com/example/platform/issues/12', publisher: 'GitHub', date: SOURCE_DAY, passage: 'We have 18 services left on SDK v2.', author: { name: 'Ada Lovelace' }, relation: 'own_repository', supports: 'The migration is open.', readAt: store.now() },
    { url: 'https://github.com/example/platform/discussions/40', canonical: 'github.com/example/platform/discussions/40', publisher: 'GitHub', date: day(-40), passage: 'SDK v2 is being retired.', author: { name: 'Charles Babbage' }, relation: 'own_repository', supports: 'The migration is planned.', readAt: store.now() },
  ],
  recordedAt: store.now(),
  confirmedAt: store.now(),
  runId,
  ...extra,
});
// What research saves as it goes, written straight to the record.
const resolve = (domain, name = 'Example Systems') =>
  store.updateAccount(domain, (account) => {
    Object.assign(account.identity, { status: 'resolved', name, industry: 'Software', headcount: 1420, hq: 'London', fundingStage: 'Series C', checkedAt: store.now() });
  });
const publish = (domain, ...people) =>
  store.updateAccount(domain, (account) => {
    for (const entry of people) account.people[entry.key] = entry;
  });
const find = (domain, extra) =>
  store.updateAccount(domain, (account) => {
    account.signals ??= { status: 'pending', runId: account.run.id, startedAt: store.now(), findings: [], tools: [], orgs: [] };
    account.signals.findings.push(finding(account.run.id, extra));
  });

// Every card a test draws or hands to Slack is kept, and the last test here reads them all.
const cards = [];
const kept = (message) => (cards.push(message), message);
// Slack, as a recorder. `answer` may refuse a call; otherwise every call succeeds and a post gets a new ts.
let posts = 0;
function slackRecorder(answer = () => undefined) {
  const calls = [];
  const call = async (operation, body) => {
    const sent = { operation, ...structuredClone(body) };
    calls.push(sent);
    if (Array.isArray(sent.blocks)) cards.push(sent);
    return answer(sent) ?? { ok: true, ts: operation === 'chat.postMessage' ? `1765250100.${String(++posts).padStart(6, '0')}` : body.ts };
  };
  return { call, calls, updates: () => calls.filter((sent) => sent.operation === 'chat.update'), last: () => calls.at(-1) };
}
// The account session, as a function that notes what it was sent.
function session(id = 'wrun_slack') {
  const delivered = [];
  return { delivered, deliver: async (message, run) => (delivered.push({ message, runId: run.id, key: researchKey(run) }), { sessionId: id }) };
}
let threads = 0;
const place = () => ({ channelId: 'C0POLYGRAPH', threadTs: `1765250000.${String(++threads).padStart(6, '0')}`, teamId: 'T0EXAMPLE' });
const mention = (at, userId = 'U0REP') => ({ ...at, mentionTs: at.threadTs, userId });
const buttons = (message) => message.blocks.filter((block) => block.type === 'actions').flatMap((block) => block.elements);
const ids = (message) => buttons(message).map((button) => button.action_id);
const types = (message) => message.blocks.map((block) => block.type);
const words = (message) => JSON.stringify(message.blocks);
// Opens a card for a domain in a new thread and returns what a click on it needs.
async function card(slack, domain) {
  const at = place();
  const opened = await openAccount(slack.call, mention(at), domain);
  assert.equal(opened.posted, true);
  return { at, key: threadKey(at.channelId, at.threadTs), click: { ...at, messageTs: opened.thread.messageTs, userId: 'U0REP' }, opened };
}

test('a domain is read from what Slack sends, and a file name or a language is never taken for one', () => {
  assert.deepEqual(domainsIn('<@U0LABBOT> <http://ramp.com|ramp.com>'), ['ramp.com']);
  assert.deepEqual(domainsIn('<@U0LABBOT> research https://www.Vercel.com/about please'), ['vercel.com']);
  assert.deepEqual(domainsIn('<@U0LABBOT> who is <mailto:ada@example.com|ada@example.com>'), ['example.com']);
  assert.deepEqual(domainsIn('<@U0LABBOT> compare <https://a.example.com> and b.example.org.'), ['a.example.com', 'b.example.org']);
  assert.deepEqual(domainsIn('ramp.com, ramp.com and RAMP.com'), ['ramp.com']);
  // A mention, a channel and a broadcast are Slack's own markup and name no company.
  assert.deepEqual(domainsIn('<!here> <#C0123|general> <@U0LABBOT> hello'), []);
  assert.deepEqual(domainsIn('<@U0LABBOT> does next.js matter? see notes.md, e.g. v2.0 in the U.S.'), []);
  // Slack links only what it takes for a site, so a linked address is trusted whatever its ending.
  assert.deepEqual(domainsIn('<@U0LABBOT> <http://cal.rs|cal.rs>'), ['cal.rs']);
});

test('the card is the saved record: what is saved is shown, and nothing else', async () => {
  const domain = 'render.example';
  await admit(domain);
  const url = 'https://cognition-gtm-review.vercel.app/accounts/render.example';
  assert.equal(accountUrl(domain), url);
  assert.equal(accountUrl(domain, { ACCOUNT_PAGE_ORIGIN: 'https://preview.example/' }), 'https://preview.example/accounts/render.example');

  // A run that has saved nothing yet: the domain, the parts of the run, and the page.
  let account = await store.readAccount(domain);
  let message = kept(report(account, { nowMs: NOW }));
  assert.deepEqual(types(message), ['header', 'plan', 'actions']);
  assert.equal(message.blocks[0].text.text, 'render.example');
  assert.equal(message.blocks[1].title, 'Researching');
  assert.deepEqual(message.blocks[1].tasks.map((task) => [task.task_id, task.title, task.status]), [
    ['company', 'Company', 'in_progress'],
    ['people', 'Buying group', 'pending'],
    ['signals', 'Public signals', 'pending'],
    ['contact', 'First contact', 'pending'],
  ]);
  // While a run is open the card offers the page and no second run.
  assert.deepEqual(buttons(message).map((button) => [button.action_id, button.url]), [[ACTION.open, url]]);
  assert.equal(message.text, 'render.example · Researching\n' + url);

  // The company, one person and one finding are saved. Each appears, in the record's own words.
  await resolve(domain, 'Render & <Co>');
  await publish(domain, person('Ada', 'Lovelace', 'Chief Technology Officer', 'Possible sponsor'), { ...person('Not', 'Published', 'Engineer', 'Practitioner'), publishedAt: undefined });
  await find(domain);
  account = await store.readAccount(domain);
  const before = fingerprint(message);
  message = kept(report(account, { nowMs: NOW }));
  assert.notEqual(fingerprint(message), before);
  assert.equal(fingerprint(message), fingerprint(report(account, { nowMs: NOW })));
  assert.deepEqual(types(message), ['header', 'plan', 'section', 'section', 'actions']);
  assert.equal(message.blocks[0].text.text, 'Render & <Co>');
  // The company's industry, size, place and funding stay on the account page.
  assert.doesNotMatch(words(message), /Software|1,420|London|Series C/);
  assert.deepEqual(message.blocks[1].tasks.map((task) => [task.title, task.status]), [
    ['Company · Render & <Co>', 'complete'],
    ['Buying group · 1 person', 'in_progress'],
    ['Public signals · 1 finding', 'in_progress'],
    ['First contact', 'pending'],
  ]);
  // The finding with one source a rep can open. Record text is shown as text: a title cannot notify a
  // channel or open a link.
  assert.equal(message.blocks[2].text.text, '*SDK migration &lt;!channel&gt; &amp; more*\nEighteen services are still on SDK v2.  ' + CITED);
  // The finding's second source, and who wrote it, are on the account page.
  assert.doesNotMatch(words(message), /discussions\/40|Charles Babbage|more source/);
  // Until the record names who to start with, the buying group is one line, without the roles.
  assert.equal(message.blocks[3].text.text, '*Buying group · 1 person*\nAda Lovelace, Chief Technology Officer');
  // Only published people, and never a contact detail: those stay on the account page. No grey lines.
  assert.doesNotMatch(words(message), /Not Published|work\.example|7946/);
  assert.ok(!types(message).includes('context'));
  assert.equal(message.text, 'Render & <Co> · Researching\nSDK migration <!channel> & more\n' + url);

  // The same record for a workspace whose Slack refuses the progress block.
  const plain = kept(report(account, { nowMs: NOW, plain: true }));
  assert.deepEqual(types(plain), ['header', 'section', 'section', 'section', 'actions']);
  assert.equal(plain.blocks[1].text.text, '*Researching*\n✓  Company · Render &amp; &lt;Co&gt;\n→  Buying group · 1 person\n→  Public signals · 1 finding');
  // Only the progress differs: the finding, the buying group and the controls are the same blocks.
  assert.deepEqual(plain.blocks.slice(2), message.blocks.slice(2));

  // The buying-group pass records its outcome, a second finding arrives, and the agent records who to start with.
  await publish(domain, person('Grace', 'Hopper', 'VP of Engineering', 'Possible evaluator'));
  await find(domain, { id: 'hiring', title: 'Hiring for developer productivity', summary: 'Two roles are open.', strength: 'weak' });
  await store.updateAccount(domain, (saved) => {
    saved.stopReason = 'The buying group is covered.';
    saved.signals.status = 'available';
    saved.signals.tools.push({ id: 'cursor-platform', name: 'Cursor', category: 'Coding agent', team: 'Platform', adoption: 'in_use', use: 'Daily.', people: [], questions: [], sources: [], recordedAt: store.now(), confirmedAt: store.now(), runId: saved.run.id });
    saved.outreach = {
      person: 'ada-lovelace',
      message: 'Ada owns the platform team. Ask how the SDK v3 migration is staffed.',
      whyNow: 'The migration is due this quarter.',
      whyNowBasis: { finding: 'sdk-migration', url: 'https://github.com/example/platform/issues/12', passage: 'We have 18 services left on SDK v2.', date: SOURCE_DAY, until: new Date(NOW + 21 * DAY).toISOString() },
      findings: ['sdk-migration'],
      at: store.now(),
      runId: saved.run.id,
    };
  });
  account = await store.readAccount(domain);
  assert.deepEqual(progress(account).map((part) => [part.title, part.status]), [
    ['Company · Render & <Co>', 'complete'],
    ['Buying group · 2 people', 'complete'],
    ['Public signals · 2 findings', 'complete'],
    ['First contact · Ada Lovelace', 'complete'],
  ]);
  message = kept(report(account, { nowMs: NOW }));
  assert.deepEqual(types(message), ['header', 'plan', 'section', 'section', 'actions']);
  // The strongest finding leads, and the one person to start with replaces the list of the group.
  assert.match(message.blocks[2].text.text, /^\*SDK migration/);
  assert.equal(message.blocks[3].text.text, '*Start with Ada Lovelace*  ·  Chief Technology Officer\nAda owns the platform team. Ask how the SDK v3 migration is staffed.\n*Why now*  The migration is due this quarter.');
  // The rest of the group, the tools and the second finding stay on the account page.
  assert.doesNotMatch(words(message), /Grace Hopper|VP of Engineering|Possible (sponsor|evaluator)|Cursor|Agentic tools|Hiring for developer productivity|Strongest of|discussions\/40/);
  assert.equal(message.text, 'Render & <Co> · Researching\nSDK migration <!channel> & more\nStart with Ada Lovelace, Chief Technology Officer\n' + url);
  // A reason to write now is shown only until the day its source stops carrying it, three weeks on here.
  // Read four weeks on, the finding still leads and who to start with stays.
  const lapsed = kept(report(account, { nowMs: NOW + 28 * DAY }));
  assert.doesNotMatch(words(lapsed), /Why now/);
  assert.equal(lapsed.blocks[2].text.text, message.blocks[2].text.text);
  assert.equal(lapsed.blocks[3].text.text, '*Start with Ada Lovelace*  ·  Chief Technology Officer\nAda owns the platform team. Ask how the SDK v3 migration is staffed.');
  // The run saved nothing in those four weeks, so it is not shown at work either: where the progress
  // was, the card says it stopped responding. A later test holds that reading on its own.
  assert.deepEqual(types(lapsed), ['header', 'section', 'section', 'section', 'actions']);
  assert.match(lapsed.blocks[1].text.text, /^\*Research stopped responding\*\n/);

  // The run closes. The progress goes, what there is to act on stays, and a refresh is offered behind
  // Slack's own confirmation, which says when the account was last researched.
  await research.settleRun(domain, 'completed');
  account = await store.readAccount(domain);
  message = kept(report(account, { nowMs: NOW }));
  // Settled, the card is four blocks: the account, the finding, who to start with, and the controls.
  assert.deepEqual(types(message), ['header', 'section', 'section', 'actions']);
  assert.equal(message.blocks[1].text.text, '*SDK migration &lt;!channel&gt; &amp; more*\nEighteen services are still on SDK v2.  ' + CITED);
  assert.match(message.blocks[2].text.text, /^\*Start with Ada Lovelace\*  ·  Chief Technology Officer\n/);
  // No line says when it was researched, how, or how much was found.
  assert.doesNotMatch(words(message), /<!date|\d+ (people|signals|findings)|Scripted|Software|London/);
  assert.deepEqual(ids(message), [ACTION.open, ACTION.research]);
  const refresh = buttons(message)[1];
  assert.deepEqual([refresh.text.text, refresh.value, refresh.confirm.confirm.text], ['Refresh', domain, 'Refresh']);
  assert.equal(refresh.confirm.text.text, `Last researched ${shownDate(account.run.finishedAt.slice(0, 10))}. A refresh rechecks the company, the buying group and public signals, and keeps what is already saved.`);
  assert.equal(message.text, 'Render & <Co> · Researched\nSDK migration <!channel> & more\nStart with Ada Lovelace, Chief Technology Officer\n' + url);

  // The same record read three months on, with nothing saved in between. Both findings have run out of
  // days, so neither is shown as the account's signal: an old one is a record on the page, and the card
  // does not offer it as what is happening now. Who to start with and the way to the page are still there.
  const aged = kept(report(account, { nowMs: NOW + 90 * DAY }));
  assert.deepEqual(types(aged), ['header', 'section', 'actions']);
  assert.equal(aged.blocks[0].text.text, 'Render & <Co>');
  assert.equal(aged.blocks[1].text.text, '*Start with Ada Lovelace*  ·  Chief Technology Officer\nAda owns the platform team. Ask how the SDK v3 migration is staffed.');
  assert.doesNotMatch(words(aged) + aged.text, /SDK migration|Eighteen services|github\.com|Hiring for developer productivity|Two roles are open|Why now|Nothing to act on/);
  assert.deepEqual(buttons(aged).map((button) => [button.action_id, button.url ?? button.value]), [[ACTION.open, url], [ACTION.research, domain]]);
  assert.equal(aged.text, 'Render & <Co> · Researched\nStart with Ada Lovelace, Chief Technology Officer\n' + url);
  // Nothing was saved to make it so: read today again, the finding leads as before.
  assert.equal(fingerprint(report(account, { nowMs: NOW })), fingerprint(message));

  // A domain no run was ever started for has no page yet, so the offer links to none.
  const offer = kept(proposal('new.example'));
  assert.equal(offer.blocks[0].text.text, '*new.example* has not been researched yet.');
  assert.deepEqual(buttons(offer).map((button) => [button.action_id, button.text.text, button.value, button.style]), [[ACTION.research, 'Research', 'new.example', 'primary'], [ACTION.dismiss, 'Not now', 'new.example', undefined]]);
  assert.doesNotMatch(words(offer) + offer.text, /https?:|confirm/);

  // A run that failed says so in the body, with the error, and offers another without a second question.
  await admit('failed.example');
  await research.settleRun('failed.example', 'failed', { error: 'The agent session could not start: no queue.' });
  const failed = kept(report(await store.readAccount('failed.example'), { nowMs: NOW }));
  assert.deepEqual(types(failed), ['header', 'section', 'actions']);
  assert.equal(failed.blocks[1].text.text, ':warning: *Research failed*\nThe agent session could not start: no queue.');
  assert.deepEqual(buttons(failed).map((button) => [button.action_id, button.text.text, Boolean(button.confirm)]), [[ACTION.open, 'Open account', false], [ACTION.research, 'Research again', false]]);
  assert.equal(failed.text, 'failed.example · Research failed\nhttps://cognition-gtm-review.vercel.app/accounts/failed.example');

  // A run that finished with nothing to act on says that, instead of showing an empty card.
  await admit('empty.example');
  await resolve('empty.example');
  await research.settleRun('empty.example', 'completed');
  const empty = kept(report(await store.readAccount('empty.example'), { nowMs: NOW }));
  assert.deepEqual([types(empty), empty.blocks[1].text.text], [['header', 'section', 'actions'], '*Nothing to act on yet*\nResearch finished without a finding or a contact.']);

  // A source's date is shown at the precision the source gives it.
  assert.deepEqual(['2026-10-02', '2026-10', '2026', undefined, 'soon'].map(shownDate), ['2 Oct 2026', 'Oct 2026', '2026', '', '']);
});

test('naming an account posts one card for the thread, however often Slack delivers the message', async () => {
  const slack = slackRecorder();
  const domain = 'acme.example';
  const at = place();
  const opened = await openAccount(slack.call, mention(at), domain);
  assert.equal(opened.posted, true);
  assert.equal(opened.follow, undefined);
  assert.equal(slack.calls.length, 1);
  const post = slack.calls[0];
  assert.deepEqual([post.operation, post.channel, post.thread_ts, post.unfurl_links], ['chat.postMessage', at.channelId, at.threadTs, false]);
  assert.deepEqual(ids(post), [ACTION.research, ACTION.dismiss]);
  assert.equal(post.text, 'acme.example has not been researched yet. Research it?');
  // Opening a card researches nothing and makes no record.
  assert.equal(await store.readAccount(domain), null);
  const thread = await threadAccount(at.channelId, at.threadTs);
  assert.deepEqual([thread.domain, thread.state, thread.messageTs, thread.askedBy], [domain, 'open', opened.thread.messageTs, 'U0REP']);

  // The same event delivered again, and another mention in the thread, post nothing.
  assert.deepEqual(await openAccount(slack.call, mention(at), domain).then((again) => [again.posted, again.reason]), [false, 'duplicate']);
  assert.deepEqual(await openAccount(slack.call, { ...at, mentionTs: '1765250000.999999', userId: 'U0REP' }, 'other.example').then((again) => [again.posted, again.reason]), [false, 'bound']);
  assert.equal(slack.calls.length, 1);

  // Two mentions that land together in a new thread post one card between them.
  const both = place();
  const raced = await Promise.all([openAccount(slack.call, { ...both, mentionTs: '1765250001.000001' }, 'race.example'), openAccount(slack.call, { ...both, mentionTs: '1765250001.000002' }, 'race.example')]);
  assert.deepEqual(raced.map((result) => result.posted).sort(), [false, true]);
  assert.equal(slack.calls.filter((sent) => sent.thread_ts === both.threadTs).length, 1);

  // A card Slack would not take leaves the thread free, so the rep can name the account again.
  const refusing = slackRecorder(() => ({ ok: false, error: 'channel_not_found' }));
  const lost = place();
  await assert.rejects(openAccount(refusing.call, mention(lost), 'lost.example'), /Slack did not take the account card for lost\.example: channel_not_found/);
  assert.equal(await threadAccount(lost.channelId, lost.threadTs), null);
  assert.equal((await openAccount(slack.call, mention(lost), 'lost.example')).posted, true);
});

test('Research starts the run the account page starts, and the card follows the record to the end in one message', async () => {
  const slack = slackRecorder();
  const domain = 'follow.example';
  const { key, click } = await card(slack, domain);
  const account = session('wrun_follow');

  const confirmed = await confirmResearch(slack.call, click, domain, account.deliver);
  assert.deepEqual([confirmed.ok, confirmed.started], [true, true]);
  // The request is the account page's own, word for word, sent once under the run's id, with no drafts asked for.
  let saved = await store.readAccount(domain);
  assert.deepEqual(account.delivered, [{ message: requestFor(domain, 'first'), runId: saved.run.id, key: 'research:' + saved.run.id }]);
  assert.equal(account.delivered[0].message, 'Research the account at domain follow.example. This is the first pass for this account.');
  assert.deepEqual([saved.run.status, saved.run.kind, saved.run.mode, saved.run.model, saved.run.sessionId], ['running', 'first', 'agent', 'anthropic/test-model', 'wrun_follow']);
  // The card that offered the research is the card that shows it.
  let update = slack.last();
  assert.deepEqual([update.operation, update.channel, update.ts], ['chat.update', click.channelId, click.messageTs]);
  assert.ok(types(update).includes('plan'));
  assert.deepEqual(ids(update), [ACTION.open]);
  let thread = await readThread(key);
  assert.deepEqual([thread.state, thread.follower, thread.runId, thread.startedBy, thread.note], ['following', confirmed.follow, saved.run.id, 'U0REP', undefined]);

  // A second click joins the run at work: no second run, no second message to the session.
  const again = await confirmResearch(slack.call, click, domain, account.deliver);
  assert.deepEqual([again.ok, again.started, account.delivered.length], [true, false, 1]);
  assert.equal((await store.readAccount(domain)).run.id, saved.run.id);
  // Its follower takes the card, and the first one stops without touching Slack.
  assert.notEqual(again.follow, confirmed.follow);
  const sent = slack.calls.length;
  assert.deepEqual(await syncAccount(slack.call, key, confirmed.follow).then((synced) => synced.done), true);
  assert.equal(slack.calls.length, sent);
  const follower = again.follow;

  // Nothing new is saved, so nothing is sent.
  assert.deepEqual(await syncAccount(slack.call, key, follower), { done: false, updated: false });
  assert.equal(slack.calls.length, sent);

  // The first finding is saved while the buying group is still being researched. The card shows it at the next look.
  await resolve(domain);
  await find(domain);
  assert.deepEqual(await syncAccount(slack.call, key, follower), { done: false, updated: true });
  update = slack.last();
  assert.equal(update.ts, click.messageTs);
  assert.match(words(update), /SDK migration/);
  assert.deepEqual(update.blocks.find((block) => block.type === 'plan').tasks.map((task) => task.status), ['complete', 'in_progress', 'in_progress', 'pending']);
  assert.deepEqual(await syncAccount(slack.call, key, follower), { done: false, updated: false });

  // A person is published, and the card changes again.
  await publish(domain, person('Ada', 'Lovelace', 'Chief Technology Officer', 'Possible sponsor'));
  assert.deepEqual(await syncAccount(slack.call, key, follower), { done: false, updated: true });
  assert.match(words(slack.last()), /Ada Lovelace/);

  // The run closes. The card shows how it ended, offers a refresh, and the follower is finished.
  await research.settleRun(domain, 'completed', { runId: saved.run.id });
  assert.deepEqual(await syncAccount(slack.call, key, follower), { done: true, updated: true });
  update = slack.last();
  // Settled, it is the account, the finding, the buying group on one line, and the controls.
  assert.deepEqual(types(update), ['header', 'section', 'section', 'actions']);
  assert.equal(update.blocks[1].text.text, '*SDK migration &lt;!channel&gt; &amp; more*\nEighteen services are still on SDK v2.  ' + CITED);
  assert.equal(update.blocks[2].text.text, '*Buying group · 1 person*\nAda Lovelace, Chief Technology Officer');
  assert.deepEqual(ids(update), [ACTION.open, ACTION.research]);
  assert.equal(buttons(update)[0].url, 'https://cognition-gtm-review.vercel.app/accounts/follow.example');
  thread = await readThread(key);
  assert.deepEqual([thread.state, thread.follower], ['open', undefined]);
  const finished = slack.calls.length;
  assert.equal((await syncAccount(slack.call, key, follower)).done, true);
  assert.equal(slack.calls.length, finished);

  // One message from the offer to the outcome: one post, and every update is to it.
  assert.equal(slack.calls.filter((call) => call.operation === 'chat.postMessage').length, 1);
  assert.ok(slack.updates().every((call) => call.ts === click.messageTs && call.channel === click.channelId));

  // Refresh on the same card starts the account's next run, as the page's Refresh does.
  const refreshed = await confirmResearch(slack.call, click, domain, account.deliver);
  saved = await store.readAccount(domain);
  assert.deepEqual([refreshed.started, saved.run.kind, saved.history.length, account.delivered.length], [true, 'refresh', 1, 2]);
  assert.equal(account.delivered[1].message, requestFor(domain, 'refresh'));
  assert.ok(types(slack.last()).includes('plan'));
  await research.settleRun(domain, 'completed', { runId: saved.run.id });
  assert.deepEqual(await syncAccount(slack.call, key, refreshed.follow), { done: true, updated: true });
});

test('a card Slack refuses or cannot take right now is tried again, and one that is gone is let go', async () => {
  // Slack refuses the progress block. The card is sent once more with progress as text, and stays that way.
  const strict = slackRecorder((sent) => (sent.blocks?.some((block) => block.type === 'plan') ? { ok: false, error: 'invalid_blocks' } : undefined));
  const plain = await card(strict, 'plain.example');
  const first = await confirmResearch(strict.call, plain.click, 'plain.example', session().deliver);
  assert.equal(first.ok, true);
  assert.deepEqual(strict.updates().map((call) => types(call).includes('plan')), [true, false]);
  assert.equal((await readThread(plain.key)).plain, true);
  await resolve('plain.example');
  assert.deepEqual(await syncAccount(strict.call, plain.key, first.follow), { done: false, updated: true });
  assert.equal(strict.updates().length, 3);
  assert.equal(strict.last().blocks[1].text.text, '*Researching*\n✓  Company · Example Systems\n→  Buying group');

  // Slack is rate limiting. The look reports it, keeps what the card last showed, and the next look sends it.
  let limited = true;
  const busy = slackRecorder((sent) => (limited && sent.operation === 'chat.update' ? { ok: false, error: 'ratelimited' } : undefined));
  const slow = await card(busy, 'busy.example');
  const second = await confirmResearch(busy.call, slow.click, 'busy.example', session().deliver);
  assert.equal(second.ok, true);
  const offered = (await readThread(slow.key)).shown;
  assert.deepEqual(await syncAccount(busy.call, slow.key, second.follow), { done: false, updated: false, reason: 'ratelimited' });
  assert.equal((await readThread(slow.key)).shown, offered);
  limited = false;
  assert.deepEqual(await syncAccount(busy.call, slow.key, second.follow), { done: false, updated: true });
  assert.notEqual((await readThread(slow.key)).shown, offered);
  // A call that throws, as a dropped connection does, is one failed look and not the end of the follower.
  let dropped = true;
  const flaky = slackRecorder(() => {
    if (!dropped) return undefined;
    dropped = false;
    throw new Error('socket hang up');
  });
  await resolve('busy.example');
  await research.settleRun('busy.example', 'completed');
  assert.deepEqual(await followFor(flaky.call, slow.key, second.follow, 2000, 10), { done: true, updated: true });
  assert.equal(flaky.calls.length, 2);

  // The card was deleted. The run carries on, and the follower lets go.
  const deleted = slackRecorder((sent) => (sent.operation === 'chat.update' ? { ok: false, error: 'message_not_found' } : undefined));
  const gone = await card(deleted, 'gone.example');
  const third = await confirmResearch(deleted.call, gone.click, 'gone.example', session().deliver);
  assert.equal(third.ok, true);
  assert.deepEqual(await syncAccount(deleted.call, gone.key, third.follow), { done: true, updated: false, reason: 'message_not_found' });
  assert.equal((await readThread(gone.key)).state, 'open');
  assert.equal((await store.readAccount('gone.example')).run.status, 'running');
});

test('research that cannot start says why on the card and leaves nothing behind', async () => {
  const slack = slackRecorder();

  // The server's daily limit is reached. No run is admitted, no record is made, and the offer stands.
  const capped = await card(slack, 'capped.example');
  const account = session();
  process.env.RESEARCH_MAX_RUNS_PER_DAY = '0';
  let refused;
  try {
    refused = await confirmResearch(slack.call, capped.click, 'capped.example', account.deliver);
  } finally {
    delete process.env.RESEARCH_MAX_RUNS_PER_DAY;
  }
  assert.equal(refused.ok, false);
  assert.match(refused.error, /^This server starts at most 0 research runs in 24 hours/);
  assert.deepEqual([account.delivered.length, await store.readAccount('capped.example')], [0, null]);
  assert.deepEqual(types(slack.last()), ['section', 'section', 'actions']);
  assert.match(slack.last().blocks[1].text.text, /^:warning: \*Research did not start\*\nThis server starts at most 0 research runs in 24 hours/);
  assert.deepEqual(ids(slack.last()), [ACTION.research, ACTION.dismiss]);
  assert.equal((await readThread(capped.key)).state, 'open');
  // The next click, once there is room, starts the run and the note goes.
  const started = await confirmResearch(slack.call, capped.click, 'capped.example', account.deliver);
  assert.deepEqual([started.ok, started.started, account.delivered.length], [true, true, 1]);
  assert.doesNotMatch(words(slack.last()), /:warning:/);
  assert.equal((await readThread(capped.key)).note, undefined);

  // The account session cannot be reached. The run that was admitted is closed as failed, and the card says so.
  const broken = await card(slack, 'broken.example');
  const failed = await confirmResearch(slack.call, broken.click, 'broken.example', async () => {
    throw new Error('queue unavailable');
  });
  assert.deepEqual([failed.ok, failed.error], [false, 'The agent session could not start: queue unavailable']);
  assert.equal((await store.readAccount('broken.example')).run.status, 'failed');
  assert.equal(slack.last().blocks[1].text.text, ':warning: *Research failed*\nThe agent session could not start: queue unavailable');
  // The refusal is the failed run's own error, so the card says it once: as how the run ended, and not
  // again as a request that did not start.
  assert.deepEqual(types(slack.last()), ['header', 'section', 'actions']);
  assert.equal(words(slack.last()).split('queue unavailable').length - 1, 1);
  assert.doesNotMatch(words(slack.last()) + slack.last().text, /Research did not start/);
  assert.equal(slack.last().text, 'broken.example · Research failed\n' + accountUrl('broken.example'));
  assert.equal((await readThread(broken.key)).note, 'The agent session could not start: queue unavailable');
  // A refusal that says something else, as the daily limit does on a later click, is still shown under it.
  const limit = 'This server starts at most 0 research runs in 24 hours and has started 0.';
  const refusedAgain = kept(report(await store.readAccount('broken.example'), { nowMs: NOW, note: limit }));
  assert.deepEqual(types(refusedAgain), ['header', 'section', 'section', 'actions']);
  assert.deepEqual(refusedAgain.blocks.slice(1, 3).map((block) => block.text.text), [':warning: *Research failed*\nThe agent session could not start: queue unavailable', ':warning: *Research did not start*\n' + limit]);
  assert.match(refusedAgain.text, /^broken\.example · Research failed\nResearch did not start: This server starts at most 0 research runs/);
  assert.deepEqual(buttons(slack.last()).map((button) => button.text.text), ['Open account', 'Research again']);
  assert.equal((await readThread(broken.key)).state, 'open');

  // The same refusals through the function the research route calls, with the status the route answers.
  process.env.RESEARCH_MAX_RUNS_PER_DAY = '0';
  try {
    assert.deepEqual(await startResearch('capped.example', account.deliver).then((result) => [result.ok, result.status]), [false, 429]);
  } finally {
    delete process.env.RESEARCH_MAX_RUNS_PER_DAY;
  }
  assert.deepEqual(await startResearch('capped.example', account.deliver).then((result) => [result.ok, result.started]), [true, false]);
});

test('an offer can be turned down, and a saved account is shown as it stands', async () => {
  const slack = slackRecorder();

  const later = await card(slack, 'later.example');
  assert.deepEqual(await dismissOffer(slack.call, later.click, 'later.example'), { dismissed: true });
  const closed = slack.last();
  assert.deepEqual([closed.operation, closed.ts, types(closed)], ['chat.update', later.click.messageTs, ['section']]);
  assert.equal(closed.blocks[0].text.text, '*later.example* was not researched. Dismissed by <@U0REP>.');
  assert.equal(await store.readAccount('later.example'), null);
  // The thread holds no account now, and the rep can name it again.
  assert.equal(await threadAccount(later.at.channelId, later.at.threadTs), null);
  assert.equal((await openAccount(slack.call, { ...later.at, mentionTs: '1765250002.000001', userId: 'U0REP' }, 'later.example')).posted, true);

  // An account researched from the page: the card shows the record with no run started, and cannot be dismissed.
  const domain = 'saved.example';
  await admit(domain);
  await resolve(domain);
  await publish(domain, person('Ada', 'Lovelace', 'Chief Technology Officer', 'Possible sponsor'));
  await research.settleRun(domain, 'completed');
  const saved = await card(slack, domain);
  assert.equal(saved.opened.follow, undefined);
  assert.deepEqual(ids(slack.last()), [ACTION.open, ACTION.research]);
  assert.match(words(slack.last()), /Example Systems/);
  assert.equal((await store.readAccount(domain)).history.length, 1);
  assert.deepEqual(await dismissOffer(slack.call, saved.click, domain), { dismissed: false });

  // A run the page started is open when the rep names the account: the card follows it without a click.
  await admit(domain);
  const live = await card(slack, domain);
  assert.equal(typeof live.opened.follow, 'string');
  assert.deepEqual([live.opened.thread.state, live.opened.thread.follower], ['following', live.opened.follow]);
  assert.ok(types(slack.last()).includes('plan'));
  // The follower looks every few milliseconds here, and ends when the run does.
  const following = followFor(slack.call, live.key, live.opened.follow, 5000, 10);
  await sleep(60);
  await research.settleRun(domain, 'completed');
  assert.deepEqual(await following.then((synced) => synced.done), true);
  assert.deepEqual(ids(slack.last()), [ACTION.open, ACTION.research]);
  // A follower with time left and nothing to do stops at its budget and says it is not finished.
  await admit(domain);
  const idle = await card(slack, domain);
  assert.deepEqual(await followFor(slack.call, idle.key, idle.opened.follow, 50, 10), { done: false, updated: false });
  await research.settleRun(domain, 'completed');
});

test('a run that stops reporting is shown as stopped, and the card’s button replaces it', async () => {
  const slack = slackRecorder();
  const domain = 'silent.example';
  const url = accountUrl(domain);
  const { key, click } = await card(slack, domain);
  const account = session('wrun_silent');
  const first = await confirmResearch(slack.call, click, domain, account.deliver);
  assert.deepEqual([first.ok, first.started], [true, true]);
  let saved = await store.readAccount(domain);
  const firstRun = saved.run.id;

  // Read at the run's last write, and nineteen minutes after it: at work, with no second run on offer.
  let at = Date.parse(saved.run.updatedAt);
  for (const nowMs of [at, at + 19 * 60_000]) {
    const working = report(saved, { nowMs });
    assert.deepEqual([types(working), ids(working), working.text], [['header', 'plan', 'actions'], [ACTION.open], 'silent.example · Researching\n' + url]);
  }
  assert.deepEqual([stalled(saved.run, at + STALLED_MS - 1), stalled(saved.run, at + STALLED_MS)], [false, true]);

  // Twenty minutes after it, with nothing saved since, the same record reads as stopped, as the account
  // page reads it. The progress goes, and the button an open run withholds is back.
  const silent = kept(report(saved, { nowMs: at + STALLED_MS }));
  assert.deepEqual(types(silent), ['header', 'section', 'actions']);
  assert.equal(silent.blocks[1].text.text, '*Research stopped responding*\nNothing has been saved for twenty minutes. Starting it again replaces this run.');
  // The company was never identified, so it is researched again with no second question.
  assert.deepEqual(buttons(silent).map((button) => [button.action_id, button.text.text, Boolean(button.confirm)]), [[ACTION.open, 'Open account', false], [ACTION.research, 'Research again', false]]);
  assert.equal(silent.text, 'silent.example · Research stopped responding\n' + url);
  // A closed run is never read as silent, however long ago it closed.
  assert.equal(stalled({ ...saved.run, status: 'completed' }, at + 10 * STALLED_MS), false);

  // What the run saved before it went silent stays on the card, under how the run stands.
  await resolve(domain);
  await publish(domain, person('Ada', 'Lovelace', 'Chief Technology Officer', 'Possible sponsor'));
  saved = await store.readAccount(domain);
  at = Date.parse(saved.run.updatedAt);
  const partial = kept(report(saved, { nowMs: at + STALLED_MS }));
  assert.deepEqual(types(partial), ['header', 'section', 'section', 'actions']);
  assert.match(partial.blocks[1].text.text, /^\*Research stopped responding\*\n/);
  assert.equal(partial.blocks[2].text.text, '*Buying group · 1 person*\nAda Lovelace, Chief Technology Officer');
  // The company is known, so the button is a refresh, behind Slack's question. No run completed, so the
  // question names no day.
  const refresh = buttons(partial)[1];
  assert.deepEqual([refresh.action_id, refresh.text.text], [ACTION.research, 'Refresh']);
  assert.equal(refresh.confirm.text.text, 'A refresh rechecks the company, the buying group and public signals, and keeps what is already saved.');
  assert.equal(partial.text, 'Example Systems · Research stopped responding\n' + url);

  // The run goes silent: the record is as it was, with its last write twenty-one minutes ago.
  const file = join(process.env.ACCOUNT_STORE_DIR, domain + '.json');
  const record = JSON.parse(readFileSync(file, 'utf8'));
  record.run.updatedAt = new Date(Date.now() - 21 * 60_000).toISOString();
  writeFileSync(file, JSON.stringify(record, null, 2));

  // The follower's next look rewrites the card. The run is still marked open, so it keeps looking: a run
  // that saves again is shown at work again.
  assert.deepEqual(await syncAccount(slack.call, key, first.follow), { done: false, updated: true });
  let update = slack.last();
  assert.deepEqual([update.operation, update.ts, types(update), ids(update)], ['chat.update', click.messageTs, ['header', 'section', 'section', 'actions'], [ACTION.open, ACTION.research]]);
  assert.match(update.blocks[1].text.text, /^\*Research stopped responding\*\n/);
  assert.deepEqual(await syncAccount(slack.call, key, first.follow), { done: false, updated: false });

  // The button starts the account's next run. The silent one is closed as failed and kept in the
  // history, and the request goes to the account's session as any refresh does.
  const again = await confirmResearch(slack.call, click, domain, account.deliver);
  assert.deepEqual([again.ok, again.started], [true, true]);
  saved = await store.readAccount(domain);
  assert.notEqual(saved.run.id, firstRun);
  assert.deepEqual([saved.run.kind, saved.run.status, saved.history.length], ['refresh', 'running', 1]);
  assert.deepEqual([saved.history[0].id, saved.history[0].status, saved.history[0].error], [firstRun, 'failed', 'The run stopped reporting progress and was replaced.']);
  assert.deepEqual(account.delivered.map((delivery) => [delivery.message, delivery.runId]), [[requestFor(domain, 'first'), firstRun], [requestFor(domain, 'refresh'), saved.run.id]]);
  // The card is at work again, held by the new run's follower. The first one stops without touching Slack.
  update = slack.last();
  assert.ok(types(update).includes('plan'));
  assert.deepEqual(ids(update), [ACTION.open]);
  assert.notEqual(again.follow, first.follow);
  const sent = slack.calls.length;
  assert.equal((await syncAccount(slack.call, key, first.follow)).done, true);
  assert.equal(slack.calls.length, sent);
  // The silent run's own turn, ending late, cannot close the run that replaced it.
  await research.settleRun(domain, 'failed', { runId: firstRun, error: 'The old turn failed.' });
  assert.deepEqual([(await store.readAccount(domain)).run.id, (await store.readAccount(domain)).run.status], [saved.run.id, 'running']);
  await research.settleRun(domain, 'completed', { runId: saved.run.id });
  assert.deepEqual(await syncAccount(slack.call, key, again.follow), { done: true, updated: true });
});

// The account page withholds a finding that cites a post on X as somebody's own words on a handle only a
// provider's profile ties to them, and a recommendation that rests on one (lib/x-authorship.ts). The card
// reads the same record by the same rule, so a rep is shown nothing in Slack that the page keeps back.
test('what only a provider’s profile attributes is kept off the card, and what stands on confirmed evidence is shown', async () => {
  const slack = slackRecorder();
  const domain = 'vendor.example';
  const url = accountUrl(domain);
  await admit(domain);
  await resolve(domain);
  await publish(domain, person('Ada', 'Lovelace', 'Chief Technology Officer', 'Possible sponsor'), person('Grace', 'Hopper', 'VP of Engineering', 'Possible evaluator'));
  // One finding rests on the company's own repository. The other, which the research named as the
  // strongest, cites a post on X as Ada's own statement, and the recommendation was written from it.
  await find(domain);
  const POST = 'https://x.com/ada_builds/status/1999000000000000001';
  const SAID = 'We are trialling a coding agent on billing this month.';
  await find(domain, {
    id: 'agent-pilot',
    title: 'Piloting a coding agent on the billing service',
    summary: 'Ada says the platform team is trialling a coding agent on billing.',
    sources: [{ url: POST, canonical: 'x.com/ada_builds/status/1999000000000000001', publisher: 'X', date: day(-2), passage: SAID, author: { name: 'Ada Lovelace', key: 'ada-lovelace' }, relation: 'employee_statement', supports: 'Ada says her team is trialling a coding agent.', readAt: store.now() }],
  });
  const MESSAGE = 'Ada wrote that her team is trialling a coding agent on billing. Ask how the trial is going.';
  // The handle is held on a provider's profile of Ada and on nothing this server read for itself.
  const handle = (evidence) => ({ handle: 'ada_builds', owner: 'person', person: 'Ada Lovelace', evidence, verifiedAt: store.now(), runId: 'an-earlier-run' });
  await store.updateAccount(domain, (saved) => {
    saved.x = { handles: [handle({ kind: 'profile', provider: 'A provider', person: 'ada-lovelace' })], searches: [] };
    saved.stopReason = 'The buying group is covered.';
    // The buying-group pass named its own first contact, from the people and their roles.
    saved.recommendation = { person: 'grace-hopper', rationale: 'Grace runs engineering day to day.', basis: 'agent', at: store.now() };
    Object.assign(saved.signals, { status: 'available', top: 'agent-pilot' });
    saved.outreach = {
      person: 'ada-lovelace',
      message: MESSAGE,
      whyNow: 'The trial runs this month.',
      whyNowBasis: { finding: 'agent-pilot', url: POST, passage: SAID, date: day(-2), until: new Date(NOW + 21 * DAY).toISOString() },
      findings: ['agent-pilot'],
      at: store.now(),
      runId: saved.run.id,
    };
  });
  // Nothing of the post, of the finding written from it, or of the recommendation that rests on it. Ada
  // is on the card only as that recommendation, so her name is not there either.
  const WITHHELD = /Piloting|coding agent|billing|trial|x\.com|ada_builds|Ada Lovelace|Why now/i;
  const SDK = '*SDK migration &lt;!channel&gt; &amp; more*\nEighteen services are still on SDK v2.  ' + CITED;
  const GRACE = '*Start with Grace Hopper*  ·  VP of Engineering\nGrace runs engineering day to day.';

  // While the run is open: the count is of the findings a rep may read, the finding on confirmed evidence
  // leads in place of the one the research named, and the first contact is the buying-group pass's.
  let account = await store.readAccount(domain);
  assert.deepEqual(progress(account).map((part) => [part.title, part.status]), [
    ['Company · Example Systems', 'complete'],
    ['Buying group · 2 people', 'complete'],
    ['Public signals · 1 finding', 'complete'],
    ['First contact · Grace Hopper', 'complete'],
  ]);
  let message = kept(report(account, { nowMs: NOW }));
  assert.deepEqual(types(message), ['header', 'plan', 'section', 'section', 'actions']);
  assert.deepEqual([message.blocks[2].text.text, message.blocks[3].text.text], [SDK, GRACE]);
  assert.doesNotMatch(words(message) + message.text, WITHHELD);
  assert.equal(message.text, 'Example Systems · Researching\nSDK migration <!channel> & more\nStart with Grace Hopper, VP of Engineering\n' + url);
  // With no first contact from the buying-group pass, nobody is recommended: the withheld recommendation
  // does not stand in, and the group is the one line it always is.
  const unled = { ...account, recommendation: undefined };
  assert.deepEqual(progress(unled).at(-1), { id: 'contact', title: 'First contact', status: 'pending' });
  const listed = kept(report(unled, { nowMs: NOW }));
  assert.deepEqual([listed.blocks[2].text.text, listed.blocks[3].text.text], [SDK, '*Buying group · 2 people*\nGrace Hopper, VP of Engineering  ·  Ada Lovelace, Chief Technology Officer']);
  assert.doesNotMatch(words(listed) + listed.text, /Start with|Piloting|coding agent|billing|trial|x\.com|ada_builds|Why now/i);

  // Settled, and posted through the same call that opens any account in a thread: the same card, with
  // the way to the page and the refresh where they always are.
  await research.settleRun(domain, 'completed');
  await card(slack, domain);
  const posted = slack.last();
  assert.deepEqual([posted.operation, types(posted), ids(posted), buttons(posted)[0].url], ['chat.postMessage', ['header', 'section', 'section', 'actions'], [ACTION.open, ACTION.research], url]);
  assert.deepEqual([posted.blocks[1].text.text, posted.blocks[2].text.text], [SDK, GRACE]);
  assert.doesNotMatch(words(posted) + posted.text, WITHHELD);
  assert.equal(posted.text, 'Example Systems · Researched\nSDK migration <!channel> & more\nStart with Grace Hopper, VP of Engineering\n' + url);

  // The handle is confirmed on a page of the company's own site. Nothing is saved again for it: the
  // finding the research named leads, and the recommendation is shown with its reason, as they were saved.
  account = await store.readAccount(domain);
  const held = JSON.stringify([account.signals, account.outreach]);
  await store.updateAccount(domain, (record) => {
    record.x.handles = [handle({ kind: 'page', url: 'https://vendor.example/team', tie: 'card', shown: 'Ada Lovelace' })];
  });
  account = await store.readAccount(domain);
  assert.equal(JSON.stringify([account.signals, account.outreach]), held);
  const confirmed = kept(report(account, { nowMs: NOW }));
  assert.deepEqual(types(confirmed), ['header', 'section', 'section', 'actions']);
  assert.equal(confirmed.blocks[1].text.text, `*Piloting a coding agent on the billing service*\nAda says the platform team is trialling a coding agent on billing.  <${POST}|X · ${shownDate(day(-2))}>`);
  assert.equal(confirmed.blocks[2].text.text, '*Start with Ada Lovelace*  ·  Chief Technology Officer\n' + MESSAGE + '\n*Why now*  The trial runs this month.');
  assert.equal(confirmed.text, 'Example Systems · Researched\nPiloting a coding agent on the billing service\nStart with Ada Lovelace, Chief Technology Officer\n' + url);
  assert.deepEqual(ids(confirmed), [ACTION.open, ACTION.research]);
  // The card differs from the one posted, so a card that is being followed is sent again.
  assert.notEqual(fingerprint(confirmed), fingerprint(posted));
});

test('outside a request the card is written with the bot token, and nothing is sent without one', async () => {
  const sent = [];
  const http = (status, body) => async (url, init) => {
    sent.push({ url: String(url), authorization: init.headers.authorization, type: init.headers['content-type'], body: JSON.parse(init.body) });
    return new Response(body === undefined ? 'slow down' : JSON.stringify(body), { status });
  };
  assert.deepEqual(await botCall({}, http(200, { ok: true }))('chat.update', { channel: 'C1', ts: '1.2' }), { ok: false, error: 'not_authed' });
  assert.equal(sent.length, 0);

  const env = { SLACK_BOT_TOKEN: 'xoxb-test-only' };
  assert.deepEqual(await botCall(env, http(200, { ok: true, ts: '1.2' }))('chat.update', { channel: 'C1', ts: '1.2', blocks: [{ type: 'divider' }] }), { ok: true, ts: '1.2' });
  assert.deepEqual(sent[0], { url: 'https://slack.com/api/chat.update', authorization: 'Bearer xoxb-test-only', type: 'application/json; charset=utf-8', body: { channel: 'C1', ts: '1.2', blocks: [{ type: 'divider' }] } });
  assert.deepEqual(await botCall(env, http(429))('chat.update', {}), { ok: false, error: 'ratelimited' });
  assert.deepEqual(await botCall(env, http(502))('chat.update', {}), { ok: false, error: 'http_502' });
  assert.deepEqual(await botCall(env, http(200, { ok: false, error: 'message_not_found' }))('chat.update', {}), { ok: false, error: 'message_not_found' });
  // The stand-in for Slack is a local test setting and is never honoured on a deployment.
  assert.equal(slackApiBase({ LAB_MOCK_PORT: '4999' }), 'http://127.0.0.1:4999/api/');
  assert.equal(slackApiBase({ LAB_MOCK_PORT: '4999', VERCEL: '1' }), 'https://slack.com/api/');
});

test('Slack and the account page start research through one function and reach one session', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const read = (...path) => readFileSync(join(root, ...path), 'utf8');
  const sources = (dir) => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sources(join(dir, entry.name)) : entry.name.endsWith('.ts') ? [join(dir, entry.name)] : []));
  const naming = (pattern) => [...sources('agent'), ...sources('lib')].filter((file) => pattern.test(read(file))).sort();

  // One function admits a run, and both ways in call it.
  assert.deepEqual(naming(/\badmitRun\(/), ['lib/research-start.ts', 'lib/research.ts']);
  assert.deepEqual(naming(/\bstartResearch\(/), ['agent/channels/research.ts', 'lib/research-start.ts', 'lib/slack-account.ts']);
  // Slack hands the request to the research channel, which sends it to the account's own address under
  // the run's id, exactly as its route does.
  const slack = read('agent', 'channels', 'slack.ts');
  const channel = read('agent', 'channels', 'research.ts');
  assert.ok(slack.includes('handoff.to(research, { domain, runId: run.id }).send(message, { auth: null, idempotencyKey: researchKey(run) })'));
  assert.ok(channel.includes('from(sessionAddress(account.domain)).send(message, { ...send, state: { runId: target.runId } })'));
  assert.ok(channel.includes('from(sessionAddress(domain)).send(message, { auth: null, idempotencyKey: researchKey(run), state: { runId: run.id } })'));
  assert.equal(researchKey({ id: 'abc' }), 'research:abc');

  // Nothing in the Slack path can show a sample: it imports no fixture and names none.
  for (const file of ['agent/channels/slack.ts', 'lib/slack-account.ts', 'lib/slack-report.ts', 'lib/slack-follow.ts', 'lib/slack-follow-start.ts', 'lib/slack-api.ts']) assert.doesNotMatch(read(file), /cards\.mjs|fixture|research_sample|arcwell|meridian/i, file);
  // The card and its follower read the record and write to Slack. Neither can reach a provider.
  const imports = (file) => [...read(file).matchAll(/^import .* from '([^']+)';$/gm)].map((match) => match[1]).sort();
  assert.deepEqual(imports('lib/slack-report.ts'), ['./roles.ts', './signals.ts', './store.ts', 'node:crypto']);
  assert.deepEqual(imports('lib/slack-account.ts'), ['./domain.ts', './research-start.ts', './slack-report.ts', './store.ts', 'node:crypto', 'node:timers/promises']);
  assert.deepEqual(imports('lib/slack-follow.ts'), ['./slack-account.ts', './slack-api.ts']);
  // Only the Slack channel starts a follower.
  assert.deepEqual(naming(/\bstartFollower\(/), ['agent/channels/slack.ts', 'lib/slack-follow-start.ts']);
});

// Last, so it reads every card the tests above drew or handed to Slack: offers, open runs, settled
// accounts, failures, refusals and dismissals.
test('no card carries a grey line, a second source or a contact detail, and every card stays small', () => {
  const states = new Set(cards.map((message) => types(message).join(' ')));
  for (const shape of ['section actions', 'section', 'header plan actions', 'header section section actions', 'header section actions']) assert.ok(states.has(shape), shape);
  for (const message of cards) {
    const shape = types(message).join(' ');
    // Slack draws a `context` block small and grey. A card is its header, its body, progress while a
    // run is open, and its controls.
    for (const type of types(message)) assert.ok(['header', 'section', 'plan', 'actions'].includes(type), shape);
    assert.doesNotMatch(words(message), /"type":"context"|<!date/, shape);
    // One source at most: the first of the strongest finding.
    assert.ok((words(message).match(/<https?:/g) ?? []).length <= 1, shape);
    // Email addresses and phone numbers stay on the account page, in the blocks and in the fallback text.
    assert.doesNotMatch(words(message) + String(message.text ?? ''), /work\.example|7946|mailto:|@work/, shape);
    // An account's card is at most the header, how the run stands, the finding, who to start with, a
    // refusal, and the controls. Settled with nothing wrong, it is four.
    assert.ok(message.blocks.length <= 6, shape);
    assert.equal(types(message).filter((type) => type === 'header').length <= 1 && types(message).filter((type) => type === 'actions').length <= 1, true, shape);
    assert.ok(typeof message.text === 'string' && message.text.length > 0, shape);
  }
});
