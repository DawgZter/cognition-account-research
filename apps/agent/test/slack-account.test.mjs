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
const { DRAFTS_WITH_CARD, FIND_COMPANY, MESSAGE_TS, NO_ACCOUNT_LIMITS, UNMENTIONED, WITHOUT_ACCOUNT, heardAuth, openCardFromTurn, overheard } = await import('../lib/slack-ambient.ts');
const { modelChoice } = await import('../lib/model.ts');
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

test('a message that mentions nobody is heard in the channel and in a thread, unless an app wrote it or it is addressed to someone', async () => {
  const slack = slackRecorder();
  const domain = 'reply.example';
  // The thread as a mention leaves it, and as every thread opened before the app heard such messages
  // was left: a card, the thread's record, and no session of the agent's, because the card was the whole
  // answer to the mention.
  const { at, key, click } = await card(slack, domain);
  const before = JSON.stringify(await readThread(key));
  const sent = slack.calls.length;
  let stamp = 0;
  const reply = (extra = {}) => ({ channelId: at.channelId, threadTs: at.threadTs, ts: `1765250500.${String(++stamp).padStart(6, '0')}`, text: 'Why is Ada the right person to reach out to?', byPerson: true, ...extra });
  // The account a heard message comes with, or why it was not heard.
  const outcome = async (extra) => {
    const heard = await overheard(reply(extra));
    return heard.hear ? (heard.thread?.domain ?? 'no account') : heard.reason;
  };

  // A reply in the account's thread is heard, and comes with the thread's record, which names the domain.
  const heard = await overheard(reply());
  assert.equal(heard.hear, true);
  assert.deepEqual([heard.thread.domain, heard.thread.messageTs, heard.thread.mentionTs, heard.thread.state], [domain, click.messageTs, at.threadTs, 'open']);
  // A link or an address in the question is not a mention of anyone.
  assert.equal(await outcome({ text: 'Is <mailto:ada@reply.example|ada@reply.example> right? See <https://reply.example/blog|their blog>.' }), domain);

  // A message in the channel itself is heard too, and so is a reply in a thread nobody opened an account
  // in, here or in another conversation. Neither comes with an account. Whether either is for the agent
  // is the agent's to decide: nothing here reads what the message says.
  assert.equal(await outcome({ threadTs: '1765250600.000001', ts: '1765250600.000001', text: 'can you research ramp.com?' }), 'no account');
  assert.equal(await outcome({ threadTs: '1765250600.000002', ts: '1765250600.000002', text: 'lunch?' }), 'no account');
  assert.equal(await outcome({ threadTs: '1765250700.000001' }), 'no account');
  assert.equal(await outcome({ channelId: 'C0ELSEWHERE' }), 'no account');
  // The app's own card and answers come back as messages. They are never heard.
  assert.equal(await outcome({ byPerson: false }), 'not a person');
  // A message that mentions the app is delivered as a mention as well, and that delivery is the one
  // answered. A message to a colleague, a group or everyone is talk between people. None gets a turn.
  for (const text of ['<@U0LABBOT> why Ada?', '<@U0COLLEAGUE> can you take this one?', 'thanks <@U0COLLEAGUE|sam>', '<!here> who has this account?', '<!channel> heads up', '<!subteam^S0SALES|@sales> yours?']) assert.equal(await outcome({ text }), 'addressed', text);

  // The card's other states. While a run fills the record the thread is still the account's, and so is a
  // card that was taken up from a click and has no mention on record.
  const set = (change) => store.updateDocument('slack-threads/' + key, (current) => ({ ...current, ...change }));
  await set({ state: 'following', follower: 'follower-1', runId: 'run-1' });
  assert.equal(await outcome(), domain);
  await set({ state: 'open', follower: undefined, runId: undefined, mentionTs: '' });
  assert.equal(await outcome(), domain);
  // A claim whose card was never posted holds no account, and neither does an offer the rep turned down.
  await set({ messageTs: undefined });
  assert.equal(await outcome(), 'no account');
  await store.updateDocument('slack-threads/' + key, () => JSON.parse(before));
  const declined = await card(slack, 'declined.example');
  assert.deepEqual(await dismissOffer(slack.call, declined.click, 'declined.example'), { dismissed: true });
  assert.equal(await outcome({ threadTs: declined.at.threadTs }), 'no account');

  // Hearing read the thread and did nothing else: nothing was sent to Slack for the first thread, its
  // record is as it was, and no account was made, so nothing was researched or looked up.
  assert.equal(slack.calls.filter((call) => call.thread_ts === at.threadTs || call.ts === click.messageTs).length, sent);
  assert.equal(JSON.stringify(await readThread(key)), before);
  assert.deepEqual([await store.readAccount(domain), await store.readAccount('declined.example')], [null, null]);
});

test('a message that asks for a company without a mention gets the card a mention gets, and research still waits for the click', async () => {
  const allowed = process.env.SLACK_ALLOWED_CHANNELS;
  delete process.env.SLACK_ALLOWED_CHANNELS;
  try {
    const slack = slackRecorder();
    const posts = () => slack.calls.filter((call) => call.operation === 'chat.postMessage').length;
    const follows = [];
    const follow = async (key, follower) => void follows.push([key, follower]);
    const domain = 'ambient.example';
    // The turn as the channel hands it to the agent: what Eve records of the Slack message that started
    // it, and that message's own ts beside it. The tool takes the place to post from these alone.
    const turn = (at, messageTs = at.threadTs) => heardAuth({ authenticator: 'slack-webhook', principalId: 'slack:T0EXAMPLE:U0REP', principalType: 'user', attributes: { channel_id: at.channelId, thread_ts: at.threadTs, team_id: at.teamId, user_id: 'U0REP' } }, messageTs);
    const root = place();
    assert.deepEqual([turn(root).attributes[MESSAGE_TS], turn(root).attributes.thread_ts, turn(root).principalId], [root.threadTs, root.threadTs, 'slack:T0EXAMPLE:U0REP']);

    // "research ambient.example", written in the channel with no mention. The card is the offer, posted
    // in the thread under that message, and the call ends the turn.
    const opened = await openCardFromTurn(slack.call, turn(root), domain, follow);
    assert.deepEqual([opened.opened, posts(), slack.calls.length], [true, 1, 1]);
    const offer = slack.last();
    assert.deepEqual([offer.operation, offer.channel, offer.thread_ts, ids(offer)], ['chat.postMessage', root.channelId, root.threadTs, [ACTION.research, ACTION.dismiss]]);
    // The thread is bound to the account exactly as a mention binds it.
    const key = threadKey(root.channelId, root.threadTs);
    const thread = await readThread(key);
    assert.deepEqual([thread.domain, thread.mentionTs, thread.askedBy, thread.teamId, thread.state, typeof thread.messageTs], [domain, root.threadTs, 'U0REP', 'T0EXAMPLE', 'open', 'string']);
    // Nothing was researched and nothing follows: there is no account record until a rep confirms.
    assert.deepEqual([await store.readAccount(domain), follows.length], [null, 0]);

    // Asked again in the thread, and for another company there: no second card, and the thread keeps
    // its account. The agent is told what to say instead.
    const again = await openCardFromTurn(slack.call, turn(root, '1765250800.000001'), domain, follow);
    assert.equal(again.opened, false);
    assert.match(again.note, /already shows the card for ambient\.example/);
    const other = await openCardFromTurn(slack.call, turn(root, '1765250800.000002'), 'other.example', follow);
    assert.equal(other.opened, false);
    assert.match(other.note, /already belongs to ambient\.example, and a thread holds one account/);
    assert.deepEqual([posts(), (await readThread(key)).domain, await store.readAccount('other.example')], [1, domain, null]);

    // The button on that card is what starts research, as on any card.
    const account = session('wrun_ambient');
    const started = await confirmResearch(slack.call, { ...root, messageTs: thread.messageTs, userId: 'U0REP', action: 'ambient-click-1' }, domain, account.deliver);
    assert.deepEqual([started.ok, started.started, account.delivered.map((delivery) => delivery.message)], [true, true, [requestFor(domain, 'first')]]);

    // Asked as a reply in a thread that has no account: the card lands in that thread and binds it, and
    // the reply is the message on record.
    const side = place();
    const inThread = await openCardFromTurn(slack.call, turn(side, '1765250801.000001'), 'side.example', follow);
    assert.deepEqual([inThread.opened, slack.calls.findLast((call) => call.operation === 'chat.postMessage').thread_ts], [true, side.threadTs]);
    assert.deepEqual([(await threadAccount(side.channelId, side.threadTs)).domain, (await threadAccount(side.channelId, side.threadTs)).mentionTs], ['side.example', '1765250801.000001']);

    // A run someone else started is already filling the record, so the card is followed from the start.
    await admit('running.example');
    const live = place();
    assert.equal((await openCardFromTurn(slack.call, turn(live), 'running.example', follow)).opened, true);
    const followed = await readThread(threadKey(live.channelId, live.threadTs));
    assert.equal(followed.state, 'following');
    assert.deepEqual(follows, [[followed.key, followed.follower]]);

    // A turn that no Slack message started has nowhere to post, and nothing is posted for it.
    const before = slack.calls.length;
    const elsewhere = place();
    for (const auth of [null, undefined, { authenticator: 'vercel-oidc', attributes: { channel_id: elsewhere.channelId, thread_ts: elsewhere.threadTs } }, { authenticator: 'slack-webhook', attributes: { channel_id: elsewhere.channelId } }, { authenticator: 'slack-webhook', attributes: { thread_ts: elsewhere.threadTs } }]) {
      const refused = await openCardFromTurn(slack.call, auth, 'nowhere.example', follow);
      assert.deepEqual([refused.opened, /Nothing was posted/.test(refused.note)], [false, true]);
    }
    // Nor in a conversation this server is not set to answer in.
    process.env.SLACK_ALLOWED_CHANNELS = 'C0ELSEWHERE';
    assert.equal((await openCardFromTurn(slack.call, turn(elsewhere), 'nowhere.example', follow)).opened, false);
    delete process.env.SLACK_ALLOWED_CHANNELS;
    assert.deepEqual([slack.calls.length, await readThread(threadKey(elsewhere.channelId, elsewhere.threadTs)), await store.readAccount('nowhere.example')], [before, null, null]);

    // A card Slack will not take leaves the thread without an account, and the agent is told to say so
    // with the account page.
    const refusing = slackRecorder(() => ({ ok: false, error: 'channel_not_found' }));
    const lost = place();
    const failed = await openCardFromTurn(refusing.call, turn(lost), 'lost-card.example', follow);
    assert.equal(failed.opened, false);
    assert.ok(failed.note.includes(accountUrl('lost-card.example')));
    assert.equal(await threadAccount(lost.channelId, lost.threadTs), null);
    assert.equal(follows.length, 1);
  } finally {
    if (allowed === undefined) delete process.env.SLACK_ALLOWED_CHANNELS;
    else process.env.SLACK_ALLOWED_CHANNELS = allowed;
  }
});

test('a company named without its domain is searched for, offered and opened only when the rep picks it, the same on every way in', async () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const read = (...path) => readFileSync(join(root, ...path), 'utf8');
  const channel = read('agent', 'channels', 'slack.ts');
  const guide = read('agent', 'instructions.md');
  const cardTool = read('agent', 'tools', 'open_account_card.ts');
  const searchTool = read('agent', 'tools', 'public_search.ts');

  // One text says what to do, and each way in carries it whole: a mention and a direct message
  // (WITHOUT_DOMAIN), and a message that mentions nobody (WITHOUT_ACCOUNT). The same holds for the text
  // that says what the tools are for where no account is held. The ways in used to carry rules of
  // their own, and those told the agent to ask for the domain and to search nothing.
  const mentioned = /const WITHOUT_DOMAIN = \[\n([\s\S]*?)\n\]\.join\(' '\);/.exec(channel)?.[1] ?? '';
  for (const shared of ['FIND_COMPANY', 'NO_ACCOUNT_LIMITS']) assert.match(mentioned, new RegExp(`\\n  ${shared},\\n`), shared);
  for (const shared of [FIND_COMPANY, NO_ACCOUNT_LIMITS]) assert.ok(WITHOUT_ACCOUNT.includes(shared));

  // The rep is not asked for a domain they do not know. The agent searches with the one search it has,
  // and searches again when the rep corrects it.
  assert.match(FIND_COMPANY, /gives a name with no website domain, find out which company it means\. Do not ask the rep for the domain first\./);
  assert.match(FIND_COMPANY, /Call public_search once, with the name and anything the rep said that tells the company apart/);
  assert.match(FIND_COMPANY, /When the rep answers with a correction or more detail, such as “no, the insurtech one”, call public_search again with it and offer again\./);
  // A few companies, each with what tells it apart, and no domain that a result did not show.
  assert.match(FIND_COMPANY, /three at most, numbered, each on a line of its own with its name, its website domain and one fact from the results that tells it apart from the others/);
  assert.match(FIND_COMPANY, /Every domain you offer is one the results show: /);
  assert.match(FIND_COMPANY, /Never give a domain from memory and never make one from the name\./);
  // Finding a company opens nothing. The rep's plain answer does, in the same thread, and the card is
  // still only the offer: research waits for its button.
  assert.match(FIND_COMPANY, /Offering opens no card/);
  assert.match(FIND_COMPANY, /When the rep picks a company you offered in this conversation, with “yes”, “the first one”, its name or its domain, call open_account_card with the domain you offered for it\./);
  assert.match(FIND_COMPANY, /The card is posted in this thread and is the whole answer: your turn ends when it is posted\. It researches nothing\. Research starts only when the rep presses the button on the card, so never say research has started\./);
  // An ask for drafts made with the research holds through the question and the pick: the agent hands it
  // to the card with the domain, is told not to ask for it again, and passes nothing else. It starts
  // nothing, like the card itself.
  assert.ok(FIND_COMPANY.includes(DRAFTS_WITH_CARD));
  assert.match(DRAFTS_WITH_CARD, /^Give open_account_card `outreach: true` when the rep asked for research and for outreach drafts together, in this message or in an earlier one of this conversation/);
  // It is told apart from a draft asked for with nothing said of research, which the pick carries with
  // `then` (test/slack-carried-draft.test.mjs): one ask, one of the two words.
  assert.match(DRAFTS_WITH_CARD, /The ask holds through your question and their pick, so never ask for it again\. Leave `outreach` out when they asked for research alone, and when they asked only for a draft to someone there and said nothing of research, which is `then` as described below\./);
  assert.match(DRAFTS_WITH_CARD, /It drafts nothing and starts nothing: /);
  // A “yes” with nothing before it, as a new direct message outside the thread arrives, is answered as that.
  assert.match(FIND_COMPANY, /When a pick arrives and this conversation shows no companies you offered, say so in one sentence/);
  // A search that did not run, or found nothing that fits, is said as that, and no domain is made up.
  assert.match(FIND_COMPANY, /When public_search answers with searched false, say that you could not search just now and ask for the company’s website domain\./);
  assert.match(FIND_COMPANY, /say that the search did not find the company, and ask for its domain or for something more that tells it apart\. Never guess a domain\.$/);
  // The rep's short answer with no mention is heard as an answer to the agent.
  assert.match(UNMENTIONED, /a short reply that only makes sense as an answer to you, such as “yes”, “the first one” or “no, the other one” after you asked which company they mean\./);

  // The tools say the same. The search is for this too, and again after a correction. The card is for a
  // domain the rep gave or a company the rep picked, and for nothing the agent remembered.
  assert.match(NO_ACCOUNT_LIMITS, /public_search is here only to find which company a rep means, and open_account_card only for a company whose domain the rep gave or that the rep picked from the ones you offered\./);
  assert.match(searchTool, /and finding which company a rep means when they name one without its website domain/);
  assert.match(searchTool, /call it again only for a different question, or when the rep corrects or adds to which company they mean/);
  assert.match(cardTool, /Or the rep has picked a company you offered in this conversation after public_search, and the domain is the one its results showed for that company\. Never call it with a domain from memory, and never for a company the rep has not picked\./);
  assert.match(guide, /## A company named without its domain/);
  assert.match(guide, /You do not ask them for the domain first\./);
  assert.match(guide, /Never give a domain from memory and never make one from the name\./);
  assert.match(guide, /call `open_account_card` with the domain you offered for it/);
  assert.match(guide, /When `public_search` answers `searched: false`, say that you could not search just now and ask for the company’s domain\./);
  // Nothing the agent reads still forbids what that text asks for.
  const readByAgent = { channel, ambient: read('lib', 'slack-ambient.ts'), guide, cardTool, searchTool };
  for (const [name, text] of Object.entries(readByAgent)) assert.doesNotMatch(text, /do not search the web|do not call `?open_account_card|delegate to nobody and do not call `?public_search|ask for the domain in one sentence|mentions you with the company’s domain|Call it only when a Slack message clearly asks/, name);

  // The search's own answer holds the agent to what it returned, beside the results themselves.
  const { publicSearch } = await import('../lib/public-search.ts');
  const searched = (results) =>
    publicSearch(
      { objective: 'The official website of the company named Example' },
      { env: { VERCEL: '1' }, log: () => undefined, step: async () => ({ calls: [{ id: 'call_1', toolName: 'parallel_search', input: {} }], results: results ? [{ id: 'call_1', toolName: 'parallel_search', output: { search_id: 'search_1', results } }] : [] }) },
    );
  const [found, nothing, failed] = [await searched([{ url: 'https://example.com/', title: 'Example', excerpts: ['Example makes software.'] }]), await searched([]), await searched(null)];
  assert.deepEqual([found.searched, nothing.searched, failed.searched], [true, true, false]);
  assert.match(found.note, /a website domain you give is one these results show, in a `url` or in the text, and never one from memory\./);
  for (const short of [nothing, failed]) assert.match(short.note, /Offer no company and no website domain from memory\./);

  // A mention or a direct message with no domain reaches the agent with its own ts beside the thread,
  // as a message without a mention does. So the card a pick opens is on record under the message that
  // picked, and that message delivered again is dropped and not read as a question about the account.
  assert.ok(channel.includes("return { auth: auth && heardAuth(auth, message.ts), guidance: WITHOUT_DOMAIN, title: 'Question · ' + message.channelId };"));
  assert.match(channel, /\n    if \(account\.mentionTs === message\.ts\) return null;\n/);

  // The rep's pick, as each way in hands it to the tool: a later message in the thread under the one
  // that named the company, in the channel and in a direct conversation. The card is the offer, in that
  // same thread, and nothing is researched or followed until the rep presses its button.
  const allowed = process.env.SLACK_ALLOWED_CHANNELS;
  delete process.env.SLACK_ALLOWED_CHANNELS;
  try {
    const slack = slackRecorder();
    const follows = [];
    const follow = async (key, follower) => void follows.push([key, follower]);
    const turn = (at, messageTs) => heardAuth({ authenticator: 'slack-webhook', principalId: 'slack:T0EXAMPLE:U0REP', principalType: 'user', attributes: { channel_id: at.channelId, thread_ts: at.threadTs, team_id: at.teamId, user_id: 'U0REP' } }, messageTs);
    for (const [at, domain] of [[place(), 'picked.example'], [{ ...place(), channelId: 'D0REPDM003' }, 'picked-in-dm.example']]) {
      const pick = '1765250900.' + at.threadTs.split('.')[1];
      const opened = await openCardFromTurn(slack.call, turn(at, pick), domain, follow);
      const offer = slack.last();
      assert.deepEqual([opened.opened, offer.operation, offer.channel, offer.thread_ts, ids(offer)], [true, 'chat.postMessage', at.channelId, at.threadTs, [ACTION.research, ACTION.dismiss]], domain);
      const thread = await threadAccount(at.channelId, at.threadTs);
      assert.deepEqual([thread.domain, thread.mentionTs, thread.state, await store.readAccount(domain)], [domain, pick, 'open', null], domain);
      // The same pick taken twice posts no second card.
      const sent = slack.calls.length;
      const again = await openCardFromTurn(slack.call, turn(at, pick), domain, follow);
      assert.deepEqual([again.opened, slack.calls.length], [false, sent], domain);
    }
    assert.equal(follows.length, 0);
  } finally {
    if (allowed === undefined) delete process.env.SLACK_ALLOWED_CHANNELS;
    else process.env.SLACK_ALLOWED_CHANNELS = allowed;
  }
});

test('a question in a thread searches fast and saves nothing, and research searches as it did', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const read = (...path) => readFileSync(join(root, ...path), 'utf8');

  // What the agent is told with each thread question, and in its instructions: the record first, then a
  // quick search for what the record does not hold, kept apart from the record in the answer.
  const slack = read('agent', 'channels', 'slack.ts');
  assert.match(slack, /answer from what it returns whenever it holds the answer/);
  assert.match(slack, /call public_search once\. It is the only way you can look anything up on the web, and its answer says whether a search ran/);
  // A search may be claimed only when one ran, and a link only when a result held it.
  assert.match(slack, /Only when it answers with searched true may you say that you searched, checked or looked something up, and every public link you give must be a url from its results/);
  assert.match(slack, /When it answers with searched false, or when you did not call it, say nothing of a search and give no public link that is not in the saved record/);
  assert.match(slack, /never state a search result as a finding/);
  assert.doesNotMatch(slack, /web_search/);
  assert.match(slack, /the research and enrichment tools will refuse, and a search saves nothing to the account/);
  // Drafts are the agent's reply in the thread, and nothing leaves it.
  assert.match(slack, /kind note for a connection note or kind message for a message[\s\S]*the review is shown either way, where only they see it/);
  const guide = read('agent', 'instructions.md');
  assert.match(guide, /call `public_search` once\. It is the only way you can look anything up on the web/);
  assert.match(guide, /Say that you searched, checked or looked something up only when `public_search` answered `searched: true` in this turn/);
  assert.match(guide, /When it answered `searched: false`, or when you did not call it, say nothing of a search and give no public link that is not in the saved record/);
  assert.match(guide, /A search result is a lead and never a finding/);
  assert.match(guide, /A search saves nothing to the account and changes no finding, recommendation or draft/);
  assert.match(guide, /Outside a Slack thread, do not call `public_search`/);
  assert.doesNotMatch(guide, /`web_search`/);

  // A message that mentions nobody reaches the agent as a quiet turn. It is told to decide who the
  // message is for before anything else, and that unclear means not for it: nothing is called, searched,
  // delegated or written, and the turn ends with no_reply.
  assert.match(slack, /\n    status: 'deferred' as const,\n/);
  // Each turn in a thread carries the replies since the agent last answered, so a message is read beside
  // the talk between people before it, also the messages that got no turn.
  assert.match(slack, /\n  threadContext: \{ since: 'last-agent-reply' \},\n/);
  assert.match(slack, /guidance: UNMENTIONED \+ ' ' \+ \(account \? inThread\(account\.domain\) : WITHOUT_ACCOUNT\),/);
  assert.match(UNMENTIONED, /^This Slack message reached you without a mention\./);
  assert.match(UNMENTIONED, /Before you call any tool or write anything, decide .* whether it is meant for you\./);
  assert.match(UNMENTIONED, /It is meant for you only when that is clear:/);
  assert.match(UNMENTIONED, /A name without a mention still names a person\. Being in a thread you answered in, or being about a company, does not make a message yours\./);
  assert.match(UNMENTIONED, /If it is not meant for you, or you cannot tell, take no action because of it: no tool, no search, no delegation and no text\./);
  assert.match(UNMENTIONED, /If you were in the middle of work in this conversation, carry on with that work as before\. Otherwise call no_reply and do nothing else\./);
  assert.doesNotMatch(UNMENTIONED + WITHOUT_ACCOUNT + slack, /When you cannot tell, answer/);
  // Where the thread has no account, a clear request for a company gets its card and nothing more.
  assert.match(WITHOUT_ACCOUNT, /clearly asks you to research, look into or open one company and gives its website domain, call open_account_card with that domain\. It posts the account’s card under the message/);
  // The one other thing the card can be given is the rep's ask for drafts with the research, by the text
  // every way in shares.
  assert.ok(WITHOUT_ACCOUNT.includes(DRAFTS_WITH_CARD));
  assert.match(WITHOUT_ACCOUNT, /It researches nothing\. Research starts only when the rep presses the button on the card, so never say research has started\./);
  assert.match(WITHOUT_ACCOUNT, /Never guess a domain\./);
  assert.match(WITHOUT_ACCOUNT, /You hold no account here, so call no research tool and delegate to nobody\./);
  // The guidance is authored text: nothing in it is built from a message.
  const authored = read('lib', 'slack-ambient.ts').split(' Opening a card from a turn\n');
  assert.equal(authored.length, 2);
  assert.doesNotMatch(authored[0], /\$\{/);
  assert.match(read('agent', 'tools', 'no_reply.ts'), /^import \{ noReply \} from 'eve\/tools\/no_reply';\n[\s\S]*\nexport default noReply;\n$/);
  assert.match(guide, /If it is not meant for you, or you cannot tell, call `no_reply` before any other tool and write nothing/);
  assert.match(guide, /`no_reply` is for that case alone/);
  // The card tool is hidden and ends the turn, so a card that is the whole answer leaves no status behind.
  const tool = read('agent', 'tools', 'open_account_card.ts');
  assert.match(tool, /\n  availableInSubagents: false,\n  label: false,\n/);
  // With no draft carried through the pick, the posted card is what ends it (test/slack-carried-draft.test.mjs holds the rest).
  assert.match(tool, /\n  endsTurn: cardEndsTurn,\n/);
  assert.match(read('lib', 'slack-ambient.ts'), /export const cardEndsTurn = \(output: CardFromTurn\) => \(output\.draft \? output\.draft === 'waiting' : output\.opened\);/);
  assert.match(guide, /`open_account_card`/);

  // The account agent has no hosted search: Eve's own tool runs inside the model call and leaves nothing
  // to audit, so it is off here, and the agent's one search is the tool that returns a receipt. That tool
  // makes one model step with Gateway's parallelSearch set to turbo and forced, and reads the tool's own
  // output (the next test holds what it makes of each outcome).
  assert.match(read('agent', 'tools', 'web_search.ts'), /^import \{ disableTool \} from 'eve\/tools';\n[\s\S]*\nexport default disableTool\(\);\s*$/);
  const lookup = read('lib', 'public-search.ts');
  assert.match(lookup, /export const SEARCH_MODE = 'turbo';/);
  assert.match(lookup, /tools: \{ parallel_search: gateway\.tools\.parallelSearch\(\{ mode: SEARCH_MODE, /);
  assert.match(lookup, /toolChoice: \{ type: 'tool', toolName: TOOL \},/);
  assert.match(read('node_modules', '@ai-sdk', 'gateway', 'dist', 'index.d.ts'), /parallelSearchModes: readonly \["turbo", /);
  const searchTool = read('agent', 'tools', 'public_search.ts');
  assert.match(searchTool, /\n  availableInSubagents: false,\n/);
  assert.match(searchTool, /ctx\.session\.auth\.current\?\.authenticator === 'slack-webhook' \? publicSearch\(input, \{ signal: ctx\.abortSignal \}\) : searchSkipped\('unavailable'\)/);
  // The specialist and its scouts keep Eve's search, as they had it.
  const search = /\nexport default webSearch\(\{ provider: 'parallel' \}\);\s*$/;
  for (const file of [['agent', 'subagents', 'signals', 'tools'], ['agent', 'subagents', 'signals', 'subagents', 'scout', 'tools']]) assert.match(read(...file, 'web_search.ts'), search, file.join('/'));

  // Research is not told to search fast, and keeps its rule: a result is a lead until the page is read.
  const signals = read('agent', 'subagents', 'signals', 'instructions.md');
  const scout = read('agent', 'subagents', 'signals', 'subagents', 'scout', 'instructions.md');
  for (const text of [signals, scout, read('agent', 'subagents', 'buying_group', 'instructions.md')]) assert.doesNotMatch(text, /turbo/i);
  assert.match(signals, /Search with `web_search` to find addresses\. A search result is a lead, not a source\./);
  assert.match(scout, /Use `web_search` to find addresses\. A search result is a lead\. Read it with `read_source` before you report it\./);

  // The thread's agent and the drafting specialist run the model they ran before: GPT-6.2 Sol at medium
  // reasoning on the Ultrafast tier, which is what a deployment chooses with nothing else set.
  const choice = modelChoice({ VERCEL: '1' });
  assert.deepEqual([choice.provider, choice.id, choice.reasoning, choice.serviceTier], ['gateway', 'openai/gpt-6.2-sol', 'medium', 'ultrafast']);
  for (const file of [['agent', 'agent.ts'], ['agent', 'subagents', 'outreach', 'agent.ts']]) assert.match(read(...file), /\n  \.\.\.agentModel\(\),\n/, file.join('/'));
});

test('a thread’s public search is one forced Parallel turbo call with a receipt, and it never says it ran when it did not', async () => {
  const { publicSearch, searchSkipped } = await import('../lib/public-search.ts');
  // A deployment with nothing else set: the agent's model through AI Gateway.
  const env = { VERCEL: '1' };
  const input = { objective: 'Turso documentation on embedded replicas', queries: ['turso embedded replicas docs', 'libsql embedded replica sync'] };
  const call = { id: 'call_1', toolName: 'parallel_search', input: { objective: input.objective, search_queries: input.queries } };
  // That call's own result, as the tool returns it.
  const settled = (output) => ({ id: 'call_1', toolName: 'parallel_search', output });
  const SECRET = 'https://docs.example.dev/embedded-replicas';
  // One search, with the step that made it and the log it wrote to, both recorded.
  async function search(answer, options = {}) {
    const asked = [];
    const lines = [];
    const step = async (ask) => {
      asked.push(ask);
      if (answer instanceof Error) throw answer;
      return answer;
    };
    return { result: await publicSearch(input, { env, step, log: (line) => lines.push(line), ...options }), asked, lines };
  }
  const receiptOf = (lines) => JSON.parse(lines[0].replace(/^public-search /, ''));

  // The search ran. The results are the tool's own: an address is kept as the provider gave it, and what
  // is not an address a rep can open is left out. Nothing is added.
  const found = await search({
    calls: [call],
    results: [settled({ search_id: 'search_1', results: [
      { url: SECRET, title: 'Embedded Replicas', publish_date: '2026-11-02', excerpts: ['Embedded replicas keep a local copy.', 'Sync on an interval.'] },
      { url: 'javascript:alert(1)', title: 'Not a page', excerpts: ['x'] },
      { url: 'docs.example.dev/no-scheme', excerpts: ['x'] },
      { title: 'No address', excerpts: ['x'] },
      { url: 'http://blog.example.dev/post', title: null, publish_date: null, excerpts: [] },
    ] })],
  });
  assert.equal(found.result.searched, true);
  assert.deepEqual(found.result.results, [
    { url: SECRET, title: 'Embedded Replicas', publishDate: '2026-11-02', excerpt: 'Embedded replicas keep a local copy. … Sync on an interval.' },
    { url: 'http://blog.example.dev/post', excerpt: '' },
  ]);
  assert.deepEqual(found.result.receipt, { backend: 'parallel', mode: 'turbo', ok: true, results: 2 });
  assert.match(found.result.note, /A Parallel search in turbo mode ran and returned 2 results\. You may say you made a quick search\./);
  assert.match(found.result.note, /give a page’s address exactly as its `url` reads here\. Give no other public link\./);
  // The step was asked once, of the agent's own model at its own reasoning and on its own tier.
  assert.deepEqual(found.asked.map((ask) => [ask.model, ask.reasoning, ask.providerOptions]), [['openai/gpt-6.2-sol', 'medium', { openai: { serviceTier: 'ultrafast' } }]]);
  const lookup = readFileSync(fileURLToPath(new URL('../lib/public-search.ts', import.meta.url)), 'utf8');
  assert.match(lookup, /\n    reasoning,\n    providerOptions,\n/);
  assert.doesNotMatch(lookup, /reasoning: '/);
  assert.deepEqual(JSON.parse(found.asked[0].prompt), { request: input.objective, queries: input.queries });
  // The receipt is one line of four things. No question, query, address or excerpt is in it.
  assert.equal(found.lines.length, 1);
  assert.deepEqual(receiptOf(found.lines), { backend: 'parallel', mode: 'turbo', ok: true, results: 2 });
  assert.doesNotMatch(found.lines[0], /Turso|replica|example\.dev|Embedded/i);

  // A search that ran and found nothing is still a search, and says so without a link.
  const empty = await search({ calls: [call], results: [settled({ search_id: 'search_2', results: [] })] });
  assert.deepEqual([empty.result.searched, empty.result.results, receiptOf(empty.lines)], [true, [], { backend: 'parallel', mode: 'turbo', ok: true, results: 0 }]);
  assert.match(empty.result.note, /The search ran and returned nothing\. .* Give no public link\./);
  // The mode on the receipt is the one the call asked for, also when the step set another.
  const slower = await search({ calls: [{ ...call, input: { ...call.input, mode: 'advanced' } }], results: [settled({ search_id: 'search_3', results: [] })] });
  assert.deepEqual(receiptOf(slower.lines), { backend: 'parallel', mode: 'advanced', ok: true, results: 0 });

  // Everything else is a search that did not run. Each says why, returns no result, and tells the agent
  // not to say it searched. The backend's error is never a success, also when it comes with a list of
  // results or an id. Only the call's own result is credited: not another call's, not another tool's,
  // and not one that does not carry Parallel's id for the search.
  const page = { url: SECRET, title: 'Embedded Replicas', excerpts: ['x'] };
  const refused = { searched: false, receipt: { backend: 'parallel', mode: 'turbo', ok: false, results: 0 } };
  for (const [answer, reason] of [
    [{ calls: [call], results: [settled({ error: 'rate_limit', message: 'Slow down: ' + SECRET })] }, 'rate_limit'],
    [{ calls: [call], results: [settled({ error: 'timeout', message: 'x', search_id: 'search_4', results: [page] })] }, 'timeout'],
    [{ calls: [call], results: [settled({ error: 'something new', message: 'x' })] }, 'failed'],
    [{ calls: [call], results: [settled({ error: { code: 500 }, search_id: 'search_5', results: [page] })] }, 'failed'],
    [{ calls: [], results: [] }, 'not_called'],
    [{ calls: [], results: [settled({ search_id: 'search_6', results: [page] })] }, 'not_called'],
    [{ calls: [{ id: 'call_1', toolName: 'other_tool', input: {} }], results: [{ id: 'call_1', toolName: 'other_tool', output: { search_id: 'search_7', results: [page] } }] }, 'not_called'],
    [{ calls: [call], results: [] }, 'failed'],
    [{ calls: [call], results: [{ id: 'call_2', toolName: 'parallel_search', output: { search_id: 'search_8', results: [page] } }] }, 'failed'],
    [{ calls: [call], results: [settled({ results: [page] })] }, 'failed'],
    [{ calls: [call], results: [settled({ search_id: '', results: [page] })] }, 'failed'],
    [{ calls: [call], results: [settled({ search_id: 'search_9', results: 'none' })] }, 'failed'],
    [{ calls: [call], results: [settled(null)] }, 'failed'],
    [new Error('fetch failed for ' + SECRET), 'failed'],
  ]) {
    const { result, lines } = await search(answer);
    assert.deepEqual([result.searched, result.reason, result.receipt, 'results' in result], [false, reason, refused.receipt, false], reason);
    assert.match(result.note, new RegExp(`^No search ran \\(${reason}\\)\\. Do not say that you searched, checked or looked anything up, and give no public link that is not in the saved record\\.`), reason);
    assert.deepEqual([lines.length, receiptOf(lines)], [1, refused.receipt], reason);
    assert.doesNotMatch(JSON.stringify(result) + lines[0], /example\.dev|Slow down/, reason);
  }

  // A server that asks its model of OpenAI directly keeps this search, where it can also reach AI
  // Gateway. The step alone goes through Gateway: the same model under Gateway's id for it, at the same
  // reasoning and on the same tier, and the receipt still says Parallel in turbo mode.
  const direct = { RESEARCH_MODEL: 'openai:gpt-6.2-sol', OPENAI_API_KEY: 'test-only' };
  assert.deepEqual([modelChoice(direct).provider, modelChoice(direct).id], ['openai', 'gpt-6.2-sol']);
  for (const reached of [{ ...direct, VERCEL: '1' }, { ...direct, AI_GATEWAY_API_KEY: 'test-only' }, { ...direct, VERCEL_OIDC_TOKEN: 'test-only' }, { RESEARCH_MODEL: 'openai:openai/gpt-6.2-sol', VERCEL: '1' }]) {
    const { result, asked, lines: logged } = await search({ calls: [call], results: [settled({ search_id: 'search_10', results: [page] })] }, { env: reached });
    assert.deepEqual([result.searched, result.receipt, receiptOf(logged)], [true, { backend: 'parallel', mode: 'turbo', ok: true, results: 1 }, { backend: 'parallel', mode: 'turbo', ok: true, results: 1 }]);
    assert.deepEqual(asked.map((ask) => [ask.model, ask.reasoning, ask.providerOptions]), [['openai/gpt-6.2-sol', 'medium', { openai: { serviceTier: 'ultrafast' } }]]);
  }

  // A server with no model the Gateway can be asked for has no search here, and no step is made for it:
  // an OpenAI key with no way to reach Gateway, an OpenAI key that names no model, another provider's
  // key, and no model at all.
  for (const other of [direct, { OPENAI_API_KEY: 'test-only', VERCEL: '1' }, { ANTHROPIC_API_KEY: 'test-only' }, { ANTHROPIC_API_KEY: 'test-only', VERCEL: '1' }, { RESEARCH_MODEL: 'scripted' }, {}]) {
    const { result, asked } = await search({ calls: [call], results: [] }, { env: other });
    assert.deepEqual([result.searched, result.reason, asked.length], [false, 'unavailable', 0]);
  }
  // Nor has a turn that no Slack message started: the tool answers for it without a step.
  const lines = [];
  assert.deepEqual([searchSkipped('unavailable', { log: (line) => lines.push(line) }).receipt, lines.length], [refused.receipt, 1]);
  // A turn that was stopped is not a search that failed.
  const stopped = new AbortController();
  stopped.abort();
  await assert.rejects(search(new Error('aborted'), { signal: stopped.signal }), /aborted/);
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
  // Only what posts a card starts a follower: the Slack channel, and the tool that opens a card for a
  // message that asked without a mention.
  assert.deepEqual(naming(/\bstartFollower\(/), ['agent/channels/slack.ts', 'agent/tools/open_account_card.ts', 'lib/slack-follow-start.ts']);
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
