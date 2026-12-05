// A draft asked for from one signal, against saved records. A rep can press “Draft outreach” on any signal
// the page lists, and what comes back is that signal's draft: written from that finding as it reads now,
// to the person named, and never the account's recommended outreach, the strongest finding's, another
// signal's, or one written from an earlier wording of this one. These tests hold that end to end on the
// agent's side: the key a draft is scoped by, the request, the brief the specialist reads, the brief Prose
// is sent, the version Prose's text is saved as with its copy, a rep's own edit of it and the send.
// Nothing here reaches a provider: accounts are written straight to a temporary store, and Prose is a
// replaced request that answers with a text the test gives it and keeps every brief it was sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'RESEARCH_MODEL', 'PROSE_API_KEY', 'PROSE_API_URL', 'PROSE_MODEL']) delete process.env[name];
const storeDir = join(mkdtempSync(join(tmpdir(), 'signal-draft-test-')), 'accounts');
Object.assign(process.env, { ACCOUNT_STORE_DIR: storeDir });

const store = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const signals = await import('../lib/signals.ts');
const outreach = await import('../lib/outreach.ts');
const rule = await import('../lib/signal-draft.ts');
const { outreachRequest, outreachTools } = await import('../lib/outreach-tools.ts');
const text = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

// ---------------------------------------------------------------- Stand-in records
const at = '2026-12-01T00:00:00.000Z';
const today = Date.now();
const dateAgo = (days) => new Date(today - days * 86_400_000).toISOString().slice(0, 10);
const person = (key, name, title, over = {}) => ({
  key,
  name,
  firstName: name.split(' ')[0],
  lastName: name.split(' ').slice(1).join(' '),
  title,
  source: 'test',
  foundBy: [],
  evidence: { role: [], company: [], identity: [] },
  observedAt: at,
  publishedAt: at,
  email: { status: 'skipped' },
  phone: { status: 'skipped' },
  ...over,
});
const ADA = 'ada-lovelace';
const GRACE = 'grace-hopper';
// The finding the account recommends, which leads: a page on the company's own site.
const JAVA = 'platform-is-retiring-its-java-8-services';
const java = {
  id: JAVA,
  title: 'Platform is retiring its Java 8 services',
  summary: 'The engineering blog gives every Java 8 service a retirement date.',
  kind: 'Deadline',
  strength: 'strong',
  date: dateAgo(1),
  usefulDays: 30,
  people: [{ name: 'Ada Lovelace', key: ADA }],
  team: 'Platform',
  sources: [{ url: 'https://example.com/engineering/retiring-java-8', canonical: 'example.com/engineering/retiring-java-8', publisher: 'example.com', date: dateAgo(1), passage: 'We are retiring every Java 8 service this year.', relation: 'company_engineering', supports: 'The platform team is retiring its Java 8 services.', readAt: at }],
  recordedAt: at,
  confirmedAt: at,
  runId: 'run',
};
// A finding that does not lead and that no recommendation cites: one person's own post on X.
const HARNESS = 'grace-built-a-harness-for-the-pilot';
const POST = 'x.com/gracehopper/status/1900000000000000002';
const harness = {
  id: HARNESS,
  title: 'Grace built an internal harness for the agent pilot',
  summary: 'A post describes an internal harness for the agent pilot.',
  kind: 'Engineering work',
  strength: 'moderate',
  date: dateAgo(3),
  usefulDays: 30,
  people: [{ name: 'Grace Hopper', key: GRACE }],
  team: 'Platform',
  sources: [{ url: 'https://' + POST, canonical: POST, publisher: 'X', date: dateAgo(3), passage: 'We built an internal harness for the agent pilot.', author: { name: 'Grace Hopper', key: GRACE }, relation: 'employee_statement', supports: 'Grace Hopper says so in her own words.', readAt: at, checked: 'page' }],
  recordedAt: at,
  confirmedAt: at,
  runId: 'run',
};
async function researched(domain, findings = [java, harness]) {
  await research.admitRun(domain, (kind) => store.newRun(kind, 'agent', 'test model'), 900_000);
  await store.updateAccount(domain, (account) => {
    account.identity = { status: 'resolved', source: 'test', name: 'Example Systems', industry: 'Software', headcount: 1200 };
    account.people = {
      [ADA]: person(ADA, 'Ada Lovelace', 'VP Engineering', { email: { status: 'found', value: 'ada@example.com' } }),
      [GRACE]: person(GRACE, 'Grace Hopper', 'Head of Platform'),
      'alan-turing': person('alan-turing', 'Alan Turing', 'Staff Engineer', { publishedAt: undefined }),
    };
    account.signals = { status: 'available', runId: account.run.id, startedAt: account.run.startedAt, top: JAVA, findings: structuredClone(findings), tools: [], orgs: [] };
    account.recommendation = { person: ADA, rationale: 'Leads engineering.', basis: 'agent', at };
    account.outreach = { person: ADA, message: 'Ada leads engineering. Ask her how the last Java 8 services are staffed.', findings: [JAVA], at, runId: account.run.id };
    // A second recommendation, for the person the post is by, about the other finding.
    account.additionalOutreach = [{ person: GRACE, message: 'Ask Grace how the remaining Java 8 services are staffed.', findings: [JAVA], at, runId: account.run.id }];
  });
  await research.settleRun(domain, 'completed');
}
const saved = (domain) => JSON.parse(readFileSync(join(storeDir, 'outreach', domain + '.json'), 'utf8'));

// ---------------------------------------------------------------- Stand-in Prose
// What the stand-in writes from the signal: a text that opens on the post and states no figure and no
// day. No model wrote it and no tool is handed it. It is what comes back from Prose's address, so what
// these tests hold is what the server does around it: which brief it sends, under which key it saves,
// what the version cites, and that the text is its copy as written.
const SIGNAL_SUBJECT = 'Your agent pilot harness';
const SIGNAL_BODY = 'Grace, you wrote that your team built an internal harness for the agent pilot. What does reviewing what the agent writes cost the team today?';
const SIGNAL_NOTE = 'Grace, you wrote that your team built an internal harness for the agent pilot. What does reviewing its output cost you today?';
const texts = (over = {}) => ({ email: { subject: SIGNAL_SUBJECT, body: SIGNAL_BODY }, linkedin: SIGNAL_NOTE, ...over });
// What it writes for Grace's recommendation, which is about the other finding.
const ADVICE_SUBJECT = 'The remaining Java 8 services';
const ADVICE_BODY = 'Grace, your engineering blog says every Java 8 service is being retired this year. How are the remaining services staffed?';
const FOR_ADVICE = { email: { subject: ADVICE_SUBJECT, body: ADVICE_BODY }, linkedin: 'Grace, your engineering blog says every Java 8 service is being retired this year. How are the remaining ones staffed?' };
// One passage of Cognition's knowledge, as the specialist would offer it, and the knowledge it is found in.
const WHAT = 'Devin is deployed at some of the largest and most complex institutions in the world.';
const knowledge = [{ source: 'cognition-messaging', text: WHAT }];
// Prose, replaced. It answers each part with the text given, and `sent` is every request it was sent:
// which part, and the brief.
function standIn(written = texts()) {
  const sent = [];
  const http = async (_url, init) => {
    const [told, brief] = JSON.parse(init.body).messages.map((message) => message.content);
    const kind = /LinkedIn/.test(told) ? 'linkedin' : 'email';
    sent.push({ kind, brief });
    return Response.json({ choices: [{ message: { content: kind === 'email' ? written.email.subject + '\n\n' + written.email.body : written.linkedin } }] });
  };
  return { sent, prose: { env: { PROSE_API_KEY: 'test-key' }, http } };
}
// Has Prose write a version, as the specialist's tool does. `over` is what the specialist passes.
const write = (domain, over = {}, written = texts(), asked = standIn(written)) => outreach.writeDraft(domain, { person: GRACE, capabilities: [WHAT], ...over }, { knowledge, nowMs: today, prose: asked.prose });
// A saved version: Prose wrote it, it cites those findings and no other, with the source of each to read
// it beside, and the text given is its copy as written.
const through = async (domain, over, findings, written = texts(), asked = standIn(written)) => {
  const made = await write(domain, over, written, asked);
  assert.equal(made.written, true, made.detail);
  assert.deepEqual([made.processing, made.findings, made.references.map((entry) => entry.finding), made.copy], ['written', findings, findings, { subject: written.email.subject, body: written.email.body, linkedin: written.linkedin }]);
  return made;
};
const SIGNAL_MOVED = /it is written from that signal as it reads now/;

test('the page and the agent work a signal’s draft key out by the same file, word for word', () => {
  const [agent, web] = [text('../lib/signal-draft.ts'), text('../../web/lib/signal-draft.ts')];
  assert.equal(web, agent, 'apps/web/lib/signal-draft.ts and apps/agent/lib/signal-draft.ts have to be the same file. Make the change in both.');
  // It asks for nothing but the record: no clock, no store and no setting.
  assert.doesNotMatch(agent, /Date\.now\(|process\.env|readAccount|fetch\(/);
  // Each app works the key out with it and holds no second copy of the rule.
  assert.match(text('../lib/signals.ts'), /import \{ signalDraftKey \} from '\.\/signal-draft\.ts';/);
  assert.match(text('../../web/lib/outreach.ts'), /import \{ signalDraftKey \} from '\.\/signal-draft\.ts';/);
  for (const [name, source] of [['lib/signals.ts', text('../lib/signals.ts')], ['lib/outreach.ts', text('../lib/outreach.ts')], ['apps/web/lib/outreach.ts', text('../../web/lib/outreach.ts')]]) assert.doesNotMatch(source, /JSON\.stringify\(\{ signal:/, name + ' builds a signal key itself');
});

test('the key holds the finding as it reads, its sources and the person, and nothing about when it was read', () => {
  // The wire value, written out: the page saves nothing, but it has to arrive at the same string.
  const revision = createHash('sha256')
    .update(JSON.stringify([harness.title, harness.summary, '', harness.date, '', 'Platform', [[POST, 'We built an internal harness for the agent pilot.', harness.date]]]))
    .digest('hex');
  const key = rule.signalDraftKey(harness, GRACE);
  assert.equal(key, JSON.stringify({ signal: HARNESS, person: GRACE, revision }));
  assert.deepEqual(rule.signalScope(key), { signal: HARNESS, person: GRACE, revision });

  // A refresh that confirms the finding as it was keeps the key: when it was read, by which run, how it
  // was rated and how long it was judged worth raising are not part of it.
  const confirmed = { ...harness, confirmedAt: '2026-12-08T00:00:00.000Z', recordedAt: '2026-12-08T00:00:00.000Z', runId: 'later', strength: 'strong', usefulDays: 60, currentUntil: '2027-01-01T00:00:00.000Z', sources: [{ ...harness.sources[0], readAt: '2026-12-08T00:00:00.000Z', supports: 'Reworded by a later run.' }] };
  assert.equal(rule.signalDraftKey(confirmed, GRACE), key);
  // Anything a draft may be written from changes it: the wording, a passage, a source added or dropped,
  // the date, the team, and whether the work is recorded as finished.
  const moved = [
    { ...harness, title: 'Grace built a harness' },
    { ...harness, summary: 'Two posts describe the harness.' },
    { ...harness, unknown: 'Whether the pilot continues.' },
    { ...harness, date: dateAgo(2) },
    { ...harness, state: 'resolved' },
    { ...harness, team: 'Developer Productivity' },
    { ...harness, sources: [{ ...harness.sources[0], passage: 'We built an internal harness for the agent pilot, and retired it.' }] },
    { ...harness, sources: [{ ...harness.sources[0], canonical: 'x.com/gracehopper/status/1900000000000000009' }] },
    { ...harness, sources: [{ ...harness.sources[0], date: dateAgo(9) }] },
    { ...harness, sources: [...harness.sources, java.sources[0]] },
    { ...harness, sources: [] },
  ];
  assert.equal(new Set([key, ...moved.map((entry) => rule.signalDraftKey(entry, GRACE))]).size, moved.length + 1);
  // The same finding to somebody else is another draft, and so is another finding to the same person.
  assert.notEqual(rule.signalDraftKey(harness, ADA), key);
  assert.notEqual(rule.signalDraftKey(java, GRACE), key);

  // A recommendation's key is never read as a signal's, and neither is anything that is not a key.
  const advice = { person: GRACE, message: 'Ask Grace about the harness.', findings: [HARNESS], at, runId: 'run' };
  assert.equal(signals.recommendationKey(advice), JSON.stringify([GRACE, advice.message, [HARNESS], '', '']));
  for (const other of [signals.recommendationKey(advice), undefined, null, '', '{', '{}', '{"signal":"a"}', JSON.stringify({ signal: 1, person: GRACE, revision }), 7]) assert.equal(rule.signalScope(other), undefined, String(other));
});

test('a signal’s draft is bound to a finding a rep may be shown and a published person', async () => {
  const domain = 'bound.example';
  await researched(domain);
  const account = await store.readAccount(domain);
  const bound = signals.standingSignalDraft(account, HARNESS, GRACE);
  assert.deepEqual([bound.key, bound.finding.id, /^[a-f0-9]{64}$/.test(bound.version)], [rule.signalDraftKey(harness, GRACE), HARNESS, true]);
  assert.equal(bound.version, signals.recommendationVersion(bound.key));
  // Any published person can be written to about it, each with a draft of their own.
  assert.notEqual(signals.standingSignalDraft(account, HARNESS, ADA).key, bound.key);
  // Nobody who is not published, no finding the account does not hold, and no empty question.
  for (const [finding, who] of [[HARNESS, 'alan-turing'], [HARNESS, 'nobody'], ['invented', GRACE], ['', GRACE], [HARNESS, '']]) assert.equal(signals.standingSignalDraft(account, finding, who), undefined, finding + ' / ' + who);

  // A finding the research took off the page has no draft, and neither has one that is withheld: it
  // cites a post on X on a handle that only a provider's profile ties to its author.
  await store.updateAccount(domain, (held) => {
    const [gone] = held.signals.findings.splice(1, 1);
    held.signals.retired = [{ ...gone, retired: { at, runId: held.run.id, reason: 'It changes nothing for a rep.' } }];
  });
  assert.equal(signals.standingSignalDraft(await store.readAccount(domain), HARNESS, GRACE), undefined);
  // The handle the post is on, as the account holds it: on a provider's profile alone, or on an
  // independent public page.
  const handle = (evidence) => store.updateAccount(domain, (held) => void (held.x = { handles: [{ handle: 'gracehopper', owner: 'person', person: 'Grace Hopper', evidence, verifiedAt: at, runId: held.run.id }], searches: [] }));
  await store.updateAccount(domain, (held) => {
    const { retired, ...back } = held.signals.retired.pop();
    held.signals.findings.push(back);
  });
  await handle({ kind: 'profile', provider: 'Crustdata, through Deepline', person: GRACE, profileUrl: 'https://www.linkedin.com/in/grace-hopper' });
  const withheld = await store.readAccount(domain);
  assert.deepEqual([signals.withheldSignals(withheld).findings, signals.standingSignalDraft(withheld, HARNESS, GRACE)], [[HARNESS], undefined]);
  // Nothing was deleted for either, so it is the same signal again once the handle is confirmed.
  await handle({ kind: 'anchor', url: 'https://github.com/grace-hopper', anchor: 'GitHub profile', shown: 'Grace Hopper gives x.com/gracehopper as their X account.', person: GRACE });
  assert.equal(signals.standingSignalDraft(await store.readAccount(domain), HARNESS, GRACE).key, bound.key);
});

test('a draft asked for from a signal that does not lead is that signal’s, from the request to the version Prose wrote and the copy a rep is shown', async () => {
  const domain = 'signal.example';
  await researched(domain);
  const account = await store.readAccount(domain);
  const bound = signals.standingSignalDraft(account, HARNESS, GRACE);
  const advice = signals.standingOutreach(account, today, GRACE);
  const adviceKey = signals.recommendationKey(signals.savedOutreach(account, GRACE));
  assert.ok(advice.version && advice.version !== bound.version);

  // Three requests to the same person are three requests: for no selection, for her recommendation, and
  // for the signal. A second press on the signal joins the first.
  const [plain, recommended, fromSignal, again] = [
    await outreach.claimDraftRequest(domain, GRACE, today),
    await outreach.claimDraftRequest(domain, GRACE, today, adviceKey),
    await outreach.claimDraftRequest(domain, GRACE, today, bound.key),
    await outreach.claimDraftRequest(domain, GRACE, today, bound.key),
  ];
  assert.equal(new Set([plain.request.id, recommended.request.id, fromSignal.request.id]).size, 3);
  assert.deepEqual([again.joined, again.request.id, fromSignal.request.recommendationKey, fromSignal.request.proseRequired], [true, fromSignal.request.id, bound.key, true]);

  // The specialist's brief is the signal's: it leads, it is the one marked, the account's recommendation
  // is not in it, and the only request in it is the one made from the signal.
  const from = { finding: HARNESS, version: bound.version };
  const brief = await outreach.outreachBrief(domain, GRACE, today, undefined, from);
  assert.equal(brief.ready, true);
  assert.deepEqual([brief.contact.key, brief.recommended, brief.signal.finding, brief.signal.version], [GRACE, undefined, HARNESS, bound.version]);
  assert.match(brief.signal.read, /The rep asked for a draft from this one signal\..*Pass `finding` and `findingVersion` to write_draft, with no `recommendationVersion` and no `findings`.*Have nothing written from the account’s recommendation, the strongest finding or a general pitch in its place/);
  assert.deepEqual(brief.findings.map((entry) => [entry.id, entry.selected, entry.strongest]), [[HARNESS, true, undefined], [JAVA, undefined, true]]);
  assert.deepEqual(brief.findings[0].sources.map((source) => [source.url, source.author, source.passage]), [['https://' + POST, 'Grace Hopper', 'We built an internal harness for the agent pilot.']]);
  assert.deepEqual([brief.asked.length, brief.lastDraft], [1, undefined]);
  // The recommendation's own brief still reads as it did, and holds no signal.
  const adviceBrief = await outreach.outreachBrief(domain, GRACE, today, advice.version);
  assert.deepEqual([adviceBrief.recommended.message, adviceBrief.signal, adviceBrief.findings[0].id], ['Ask Grace how the remaining Java 8 services are staffed.', undefined, JAVA]);
  // A version that is not this signal's for this person selects nothing: another person's, the
  // recommendation's, a signal named with no person, and a signal beside a recommendation.
  const refused = [
    await outreach.outreachBrief(domain, ADA, today, undefined, from),
    await outreach.outreachBrief(domain, GRACE, today, undefined, { finding: HARNESS, version: advice.version }),
    await outreach.outreachBrief(domain, GRACE, today, undefined, { finding: JAVA, version: bound.version }),
    await outreach.outreachBrief(domain, GRACE, today, undefined, { finding: HARNESS, version: '' }),
    await outreach.outreachBrief(domain, undefined, today, undefined, from),
    await outreach.outreachBrief(domain, GRACE, today, advice.version, from),
  ];
  for (const answer of refused) assert.deepEqual([answer.ready, /^That signal changed or was withdrawn/.test(answer.note)], [false, true]);

  // The write: the finding and its version say which signal, and both have to be the signal the account
  // holds now for this person. Another finding under the signal's version, a version with no finding, a
  // finding with no version, the recommendation named as well, the recommendation's version, somebody
  // else's version, another finding offered beside it, and a write with no selection while only selected
  // requests are open are each refused, and Prose is asked for nothing.
  const unasked = standIn();
  const refuse = (over, why) => assert.rejects(write(domain, over, texts(), unasked), why);
  await refuse({ finding: JAVA, findingVersion: bound.version }, SIGNAL_MOVED);
  await refuse({ findingVersion: bound.version }, SIGNAL_MOVED);
  await refuse({ finding: HARNESS }, SIGNAL_MOVED);
  await refuse({ finding: HARNESS, findingVersion: bound.version, recommendationVersion: advice.version }, SIGNAL_MOVED);
  await refuse({ finding: HARNESS, findingVersion: advice.version }, SIGNAL_MOVED);
  await refuse({ person: ADA, finding: HARNESS, findingVersion: bound.version }, SIGNAL_MOVED);
  await refuse({ finding: HARNESS, findingVersion: bound.version, findings: [JAVA, HARNESS] }, /The rep asked for a draft from one signal, grace-built-a-harness-for-the-pilot, and it is written from that finding and its own sources alone/);
  await outreach.closeRequests(domain, [plain.request.id], { outcome: 'cancelled' });
  await refuse({}, /selects a recommendation or one signal/);
  assert.deepEqual([unasked.sent.length, saved(domain).drafts], [0, []]);

  // Prose is asked once for each part, with one brief. It holds the selected finding with its own source,
  // in its author's words, and nothing else about the account's evidence: not the finding that leads, and
  // not the recommendation, though Grace has one.
  const asked = standIn();
  const written = await write(domain, { finding: HARNESS, findingVersion: bound.version }, texts(), asked);
  // What it wrote is the version's copy from this write on, and the answer carries no key.
  const SIGNAL_COPY = { subject: SIGNAL_SUBJECT, body: SIGNAL_BODY, linkedin: SIGNAL_NOTE };
  assert.deepEqual([written.written, written.processing, written.findings, written.to.name, written.recommendationKey, written.copy], [true, 'written', [HARNESS], 'Grace Hopper', undefined, SIGNAL_COPY]);
  assert.deepEqual([asked.sent.map((entry) => entry.kind).sort(), new Set(asked.sent.map((entry) => entry.brief)).size], [['email', 'linkedin'], 1]);
  const sentBrief = asked.sent[0].brief;
  assert.match(sentBrief, /The rep asked for a message from this one finding, so the message opens on it, also where it has aged: on what its own sources say, in the company’s terms, to this person\. Write no general pitch in its place\./);
  assert.match(sentBrief, /\n1\. Grace built an internal harness for the agent pilot\n/);
  assert.match(sentBrief, /Written by Grace Hopper, who is the person you are writing to\.[^\n]*\n   Passage: “We built an internal harness for the agent pilot\.”/);
  assert.doesNotMatch(sentBrief, /Java 8|WHAT THE ACCOUNT RESEARCH RECOMMENDS RAISING|Ask Grace how|the rep chose them/);
  assert.equal(sentBrief.match(/\n\d+\. [^\n]+\n[^\n]*\n   How it stands today:/g).length, 1, 'one finding, and no other');
  // What the rep is given to read it beside is that finding's own source, and no other.
  assert.deepEqual(written.references.map((entry) => [entry.finding, entry.title, entry.url]), [[HARNESS, harness.title, 'https://' + POST]]);

  // The version says which signal, and holds what its brief held: that finding and no recommendation.
  const version = saved(domain).drafts.at(-1);
  assert.deepEqual([version.id, version.person, version.recommendationKey, version.findings, version.written.given.findings, version.written.given.recommended, version.written.by], [written.id, GRACE, bound.key, [HARNESS], [HARNESS], undefined, 'Prose']);
  // It is counted for the request made from the signal and for no other.
  const listed = (id) => saved(domain).requests.find((entry) => entry.id === id).drafts;
  assert.deepEqual([listed(fromSignal.request.id), listed(recommended.request.id), listed(plain.request.id)], [[written.id], [], []]);

  // Read back, and read to send, it is that text on the signal's own finding and on no other, with
  // nothing between the write and the rep.
  const [shown] = (await outreach.outreachReadback(domain)).drafts;
  assert.deepEqual([shown.id, shown.processing.state, shown.findings, shown.copy], [written.id, 'written', [HARNESS], SIGNAL_COPY]);
  const sendable = await outreach.latestDraft(domain, GRACE);
  assert.deepEqual([sendable.ready, sendable.draft.id, sendable.draft.findings, sendable.copy], [true, written.id, [HARNESS], SIGNAL_COPY]);
  // It is the last draft in the signal's brief, with the copy the rep has, and in nobody else's selection.
  const lastOfSignal = (await outreach.outreachBrief(domain, GRACE, today, undefined, from)).lastDraft;
  assert.deepEqual([lastOfSignal.id, lastOfSignal.writtenBy, lastOfSignal.processing, lastOfSignal.findings, lastOfSignal.shown, lastOfSignal.notShown], [written.id, 'Prose', 'written', [HARNESS], SIGNAL_COPY, undefined]);
  assert.equal((await outreach.outreachBrief(domain, GRACE, today, advice.version)).lastDraft, undefined);
  const ada = signals.standingSignalDraft(account, HARNESS, ADA);
  const adaBrief = await outreach.outreachBrief(domain, ADA, today, undefined, { finding: HARNESS, version: ada.version });
  assert.deepEqual([adaBrief.ready, adaBrief.contact.key, adaBrief.lastDraft], [true, ADA, undefined]);
  // The finding names Grace and its one source is hers. A rep can still ask for its draft to Ada. The
  // specialist's brief then says the record ties Ada to none of it, and Prose is told the same in its
  // own brief, with whose words the source is. Grace's own briefs say no such thing.
  assert.match(adaBrief.signal.read, /The record does not name this person in the finding, and none of its sources is theirs: the rep chose them for it\. Prose is told so, and to write to them about it as something at their company, saying whose words a source is, and not as something they said, own, lead or work on\./);
  assert.doesNotMatch(brief.signal.read, /the rep chose them/);
  const toAda = standIn(texts({ email: { subject: 'The agent pilot harness', body: 'Ada, Grace Hopper wrote that the platform team built an internal harness for the agent pilot. Is what reviewing an agent’s output costs something you look at?' }, linkedin: 'Ada, Grace Hopper wrote that the platform team built an internal harness for the agent pilot. Is review cost something you look at?' }));
  const forAda = await write(domain, { person: ADA, finding: HARNESS, findingVersion: ada.version }, undefined, toAda);
  assert.equal(forAda.written, true, forAda.detail);
  assert.match(toAda.sent[0].brief, /The record does not name this person in the finding, and none of its sources is theirs: the rep chose them for it\. Write to them about it as something at their company, and say whose words a source is\. Do not write that they said it, own it, lead it or work on it, and ask no question that assumes they do\./);
  assert.match(toAda.sent[0].brief, /Written by Grace Hopper, who is not the person you are writing to\./);
  // The version to Ada is saved with its copy like any other, under her own key for the signal, citing
  // that finding and its source.
  assert.deepEqual([forAda.processing, forAda.findings, forAda.references.map((entry) => [entry.finding, entry.url]), forAda.copy.body], ['written', [HARNESS], [[HARNESS, 'https://' + POST]], 'Ada, Grace Hopper wrote that the platform team built an internal harness for the agent pilot. Is what reviewing an agent’s output costs something you look at?']);
  assert.deepEqual([saved(domain).drafts.at(-1).id, saved(domain).drafts.at(-1).recommendationKey], ['ada-lovelace-v1', ada.key]);

  // A version written for the recommendation afterwards does not become the signal's, nor the other way.
  const forAdvice = await through(domain, { recommendationVersion: advice.version }, [JAVA], FOR_ADVICE);
  assert.equal(saved(domain).drafts.at(-1).recommendationKey, adviceKey);
  assert.equal((await outreach.outreachBrief(domain, GRACE, today, undefined, from)).lastDraft.id, written.id);
  assert.equal((await outreach.outreachBrief(domain, GRACE, today, advice.version)).lastDraft.id, forAdvice.id);

  // A change the rep asks for to the signal's draft starts from the signal's own copy. The
  // recommendation's version is the later one to her, and none of it is handed to Prose.
  const revising = standIn();
  const next = await write(domain, { finding: HARNESS, findingVersion: bound.version, revise: true }, texts(), revising);
  assert.equal(next.written, true, next.detail);
  assert.ok(revising.sent[0].brief.includes('THE TEXT THE REP HAS NOW') && revising.sent[0].brief.includes(SIGNAL_BODY));
  assert.doesNotMatch(revising.sent[0].brief, /Java 8|How are the remaining/);
  assert.deepEqual([saved(domain).drafts.at(-1).recommendationKey, saved(domain).drafts.at(-1).written.given.previous], [bound.key, written.id]);
});

test('a draft from a signal never starts from a draft written for the person in general', async () => {
  const domain = 'general.example';
  await researched(domain);
  const bound = signals.standingSignalDraft(await store.readAccount(domain), HARNESS, GRACE);
  // A draft to Grace in general, about the same finding, with nothing selected: it has its copy, in
  // words of its own, and it is the latest to her.
  const GENERAL = { email: { subject: 'Reviewing what agents write', body: 'Grace, the harness your team built for the agent pilot caught my eye. Would it help to compare notes on how other platform teams review what an agent writes?' }, linkedin: 'Grace, the harness your team built for the agent pilot caught my eye. Would value connecting.' };
  const general = await through(domain, { findings: [HARNESS] }, [HARNESS], GENERAL);
  assert.deepEqual([general.processing, saved(domain).drafts.at(-1).recommendationKey], ['written', undefined]);

  // The signal's draft is asked for as a revision. No version was written from the signal yet, so there
  // is no copy of its own to change, and the general one is not handed on in its place.
  const asked = standIn();
  const first = await write(domain, { finding: HARNESS, findingVersion: bound.version, revise: true }, texts(), asked);
  assert.equal(first.written, true, first.detail);
  assert.doesNotMatch(asked.sent[0].brief, /THE TEXT THE REP HAS NOW|caught my eye/);
  assert.deepEqual([saved(domain).drafts.at(-1).recommendationKey, saved(domain).drafts.at(-1).written.given.previous], [bound.key, undefined]);
  // What Prose wrote from the signal is that version's copy at once. The signal's brief gives it as its
  // last one, with that text, and never the general one.
  const SIGNAL_COPY = { subject: SIGNAL_SUBJECT, body: SIGNAL_BODY, linkedin: SIGNAL_NOTE };
  const signalBrief = await outreach.outreachBrief(domain, GRACE, today, undefined, { finding: HARNESS, version: bound.version });
  assert.deepEqual([first.processing, first.copy, signalBrief.lastDraft.id, signalBrief.lastDraft.processing, signalBrief.lastDraft.shown], ['written', SIGNAL_COPY, first.id, 'written', SIGNAL_COPY]);
  // A change the rep then asks for starts from the signal's own copy, and from nothing of the general one.
  const again = standIn();
  const second = await write(domain, { finding: HARNESS, findingVersion: bound.version, revise: true }, texts(), again);
  assert.equal(second.written, true, second.detail);
  assert.ok(again.sent[0].brief.includes('THE TEXT THE REP HAS NOW') && again.sent[0].brief.includes(SIGNAL_BODY));
  assert.doesNotMatch(again.sent[0].brief, /caught my eye/);
  assert.deepEqual([saved(domain).drafts.at(-1).recommendationKey, saved(domain).drafts.at(-1).written.given.previous], [bound.key, first.id]);
});

test('a draft written from a signal is that signal’s only while the signal reads as it did', async () => {
  const domain = 'revised.example';
  await researched(domain);
  const before = signals.standingSignalDraft(await store.readAccount(domain), HARNESS, GRACE);
  const from = { finding: HARNESS, version: before.version };
  const selection = { finding: HARNESS, findingVersion: before.version };
  await outreach.claimDraftRequest(domain, GRACE, today, before.key);
  const written = await through(domain, selection, [HARNESS]);
  // Read back, it is the signal's draft with the copy Prose wrote.
  assert.deepEqual([(await outreach.outreachReadback(domain)).drafts[0].copy.body, written.copy.body], [SIGNAL_BODY, SIGNAL_BODY]);

  // A refresh confirms the finding as it was: the same key, and the version stands.
  await store.updateAccount(domain, (account) => {
    const held = account.signals.findings.find((entry) => entry.id === HARNESS);
    Object.assign(held, { confirmedAt: '2026-12-08T00:00:00.000Z', runId: 'later' });
    held.sources[0].readAt = '2026-12-08T00:00:00.000Z';
  });
  assert.equal(signals.standingSignalDraft(await store.readAccount(domain), HARNESS, GRACE).key, before.key);
  assert.equal((await outreach.outreachBrief(domain, GRACE, today, undefined, from)).lastDraft.id, written.id);
  assert.equal((await outreach.latestDraft(domain, GRACE)).ready, true);
  // A second version is written from it, and is the copy to send while the signal reads as it did.
  const second = await write(domain, { ...selection, revise: true });
  assert.deepEqual([second.written, second.processing, (await outreach.latestDraft(domain, GRACE)).draft.id], [true, 'written', second.id]);

  // The research publishes the finding again with what a later post says. The page now shows another
  // passage, so the versions written from the earlier one are no longer this signal's drafts: its brief
  // is refused, nothing more is written under it, and neither is sent.
  await store.updateAccount(domain, (account) => {
    const held = account.signals.findings.find((entry) => entry.id === HARNESS);
    held.summary = 'A later post says the harness was retired.';
    held.sources[0].passage = 'We built an internal harness for the agent pilot, and have since retired it.';
  });
  const after = signals.standingSignalDraft(await store.readAccount(domain), HARNESS, GRACE);
  assert.notEqual(after.key, before.key);
  assert.deepEqual([(await outreach.outreachBrief(domain, GRACE, today, undefined, from)).ready], [false]);
  const unasked = standIn();
  await assert.rejects(write(domain, selection, texts(), unasked), SIGNAL_MOVED);
  assert.equal(unasked.sent.length, 0);
  // What Prose wrote was the copy while the signal stood. It is the signal that withholds it now, for
  // the latest version and the one before it alike, and nothing of either is handed to a send.
  const stale = await outreach.latestDraft(domain, GRACE);
  assert.deepEqual([stale.ready, /^The latest draft to Grace Hopper is not sent\. It was written from a signal that has since changed or been withdrawn\./.test(stale.note), stale.copy, stale.draft], [false, true, undefined, undefined]);
  assert.doesNotMatch(JSON.stringify(stale), /internal harness|reviewing what the agent writes/);
  // Read back, both versions are history, the latest first: each says the signal moved, and neither has
  // copy.
  const [later, historical] = (await outreach.outreachReadback(domain)).drafts;
  assert.deepEqual([later.id, later.copy, historical.id, historical.copy], [second.id, undefined, written.id, undefined]);
  for (const entry of [later, historical]) assert.match(entry.replaced, /signal/);
  // The signal as it reads now starts from nothing: no earlier copy is handed to its brief, or to Prose.
  const next = await outreach.outreachBrief(domain, GRACE, today, undefined, { finding: HARNESS, version: after.version });
  assert.deepEqual([next.ready, next.lastDraft, next.findings[0].sources[0].passage], [true, undefined, 'We built an internal harness for the agent pilot, and have since retired it.']);
  const renewed = standIn(texts({ email: { subject: SIGNAL_SUBJECT, body: 'Grace, you wrote that your team built an internal harness for the agent pilot and has since retired it. What took its place?' }, linkedin: 'Grace, you wrote that your team built an internal harness for the agent pilot and has since retired it. What took its place?' }));
  const fresh = await write(domain, { finding: HARNESS, findingVersion: after.version, revise: true }, undefined, renewed);
  assert.equal(fresh.written, true, fresh.detail);
  assert.doesNotMatch(renewed.sent[0].brief, /THE TEXT THE REP HAS NOW|What does reviewing what the agent writes cost/);
  assert.match(renewed.sent[0].brief, /Passage: “We built an internal harness for the agent pilot, and have since retired it\.”/);
  // Nothing was deleted or rewritten for any of this.
  assert.deepEqual(saved(domain).drafts.map((entry) => [entry.id, entry.recommendationKey]), [[written.id, before.key], [second.id, before.key], [fresh.id, after.key]]);
});

test('a recommendation that links a verified post and a draft from the signal that rests on the same post are two drafts, each read by its own rule', async () => {
  const domain = 'cited.example';
  await researched(domain);
  // Grace's handle stands on the company's own page, and her recommendation links her post: the same post
  // the harness finding rests on.
  const linked = { url: 'https://' + POST, canonical: POST, date: harness.date, passage: harness.sources[0].passage, author: { name: 'Grace Hopper', key: GRACE } };
  const onPage = { kind: 'page', url: 'https://example.com/team', tie: 'card', shown: '### Grace Hopper [X](https://x.com/gracehopper)' };
  const handle = (evidence) => store.updateAccount(domain, (account) => void (account.x = { handles: [{ handle: 'gracehopper', owner: 'person', person: 'Grace Hopper', evidence, verifiedAt: at, runId: account.run.id }], searches: [] }));
  const link = (posts) => store.updateAccount(domain, (account) => void (posts ? (account.additionalOutreach[0].posts = posts) : delete account.additionalOutreach[0].posts));
  await handle(onPage);
  await link([linked]);
  const account = await store.readAccount(domain);
  const advice = signals.standingOutreach(account, today, GRACE);
  const adviceKey = signals.recommendationKey(signals.savedOutreach(account, GRACE));
  const bound = signals.standingSignalDraft(account, HARNESS, GRACE);
  const from = { finding: HARNESS, version: bound.version };

  // The recommendation's key carries the post it links and stays a list. The signal's is its own, and
  // neither is ever read as the other.
  assert.equal(adviceKey, JSON.stringify([GRACE, 'Ask Grace how the remaining Java 8 services are staffed.', [JAVA], '', '', [POST]]));
  assert.deepEqual([rule.signalScope(adviceKey), rule.signalScope(bound.key).signal, bound.key === rule.signalDraftKey(harness, GRACE)], [undefined, HARNESS, true]);
  assert.deepEqual(advice.posts, [{ url: 'https://' + POST, date: harness.date, passage: harness.sources[0].passage, author: 'Grace Hopper' }]);

  // The recommendation's brief has its note and the post it links. The signal's brief has neither: it
  // reads the post where the finding quotes it, as that finding's own source.
  const adviceBrief = await outreach.outreachBrief(domain, GRACE, today, advice.version);
  const signalBrief = await outreach.outreachBrief(domain, GRACE, today, undefined, from);
  assert.deepEqual([adviceBrief.recommended.posts, adviceBrief.signal, adviceBrief.findings[0].id], [advice.posts, undefined, JAVA]);
  assert.deepEqual([signalBrief.recommended, signalBrief.signal.finding, signalBrief.findings[0].id, signalBrief.findings[0].sources.map((source) => source.url)], [undefined, HARNESS, HARNESS, ['https://' + POST]]);

  // One version is written for each, under its own key. Prose is handed the recommendation's note with
  // the post it links, in its author's own words and as a source, beside the finding the note cites.
  // The same post reaches the signal's draft only as that finding's own source, with no note beside it.
  await outreach.claimDraftRequest(domain, GRACE, today, adviceKey);
  await outreach.claimDraftRequest(domain, GRACE, today, bound.key);
  const [advised, signalled] = [standIn(FOR_ADVICE), standIn()];
  const forAdvice = await through(domain, { recommendationVersion: advice.version }, [JAVA], FOR_ADVICE, advised);
  const forSignal = await through(domain, { finding: HARNESS, findingVersion: bound.version }, [HARNESS], texts(), signalled);
  assert.match(advised.sent[0].brief, /WHAT THE ACCOUNT RESEARCH RECOMMENDS RAISING\n[^\n]*The rep chose it[^\n]*\nAsk Grace how the remaining Java 8 services are staffed\.\nThe recommendation links these posts\. Each is a source: its author’s own words, which are theirs and not their team’s or their company’s\.[^\n]*\n  Source: a post of their own, one employee’s own words, which are theirs and not the company’s\. Written by Grace Hopper, who is the person you are writing to\. Published \d{4}-\d{2}-\d{2}\.\n  Passage: “We built an internal harness for the agent pilot\.”/);
  assert.match(advised.sent[0].brief, /\n1\. Platform is retiring its Java 8 services\n/);
  assert.doesNotMatch(advised.sent[0].brief, /Grace built an internal harness for the agent pilot\n/);
  assert.doesNotMatch(signalled.sent[0].brief, /The recommendation links these posts|WHAT THE ACCOUNT RESEARCH RECOMMENDS RAISING|Java 8/);
  assert.match(signalled.sent[0].brief, /\n   Passage: “We built an internal harness for the agent pilot\.”/);
  // A post is not a finding: each version still cites a published finding, and gives that finding's
  // source to read it beside. The recommendation's version records that its brief held a post, and the
  // signal's that it held none.
  assert.deepEqual([forAdvice.references.map((entry) => [entry.finding, entry.url]), forSignal.references.map((entry) => [entry.finding, entry.url])], [[[JAVA, java.sources[0].url]], [[HARNESS, 'https://' + POST]]]);
  assert.deepEqual(saved(domain).drafts.map((entry) => [entry.id, entry.recommendationKey, entry.written.given.posts, entry.written.given.recommended]), [[forAdvice.id, adviceKey, true, true], [forSignal.id, bound.key, undefined, undefined]]);
  const last = async () => [(await outreach.outreachBrief(domain, GRACE, today, signals.standingOutreach(await store.readAccount(domain), today, GRACE)?.version)).lastDraft?.id, (await outreach.outreachBrief(domain, GRACE, today, undefined, from)).lastDraft?.id];
  assert.deepEqual(await last(), [forAdvice.id, forSignal.id]);

  // The recommendation is recorded again without the post. It is other advice now, so the version written
  // for it with the post is not its draft. The signal's draft does not depend on the recommendation at all.
  await link(undefined);
  assert.notEqual(signals.recommendationKey(signals.savedOutreach(await store.readAccount(domain), GRACE)), adviceKey);
  assert.equal((await outreach.outreachBrief(domain, GRACE, today, advice.version)).ready, false);
  assert.deepEqual(await last(), [undefined, forSignal.id]);
  const [stillCurrent, replaced] = (await outreach.outreachReadback(domain)).drafts;
  assert.equal(stillCurrent.id, forSignal.id);
  assert.equal(stillCurrent.copy.body, forSignal.copy.body);
  assert.deepEqual([replaced.id, replaced.copy], [forAdvice.id, undefined]);
  await link([linked]);
  assert.deepEqual(await last(), [forAdvice.id, forSignal.id]);

  // The handle turns out to be held on a provider's word alone. The post is then nobody's verified words:
  // the recommendation that links it is withheld whole, and so is the finding that rests on it, with the
  // draft written from each. Nothing is deleted, and both read as they did once the handle stands again.
  await handle({ kind: 'profile', provider: 'A provider', person: GRACE });
  const doubted = await store.readAccount(domain);
  const withheld = signals.standingOutreach(doubted, today, GRACE);
  assert.deepEqual([typeof withheld.messageWithheld, withheld.version, withheld.posts, signals.standingSignalDraft(doubted, HARNESS, GRACE)], ['string', undefined, undefined, undefined]);
  assert.deepEqual([(await outreach.outreachBrief(domain, GRACE, today, advice.version)).ready, (await outreach.outreachBrief(domain, GRACE, today, undefined, from)).ready], [false, false]);
  // Nothing is written from either while it is withheld, and Prose is not asked.
  const unasked = standIn();
  await assert.rejects(write(domain, { recommendationVersion: advice.version }, FOR_ADVICE, unasked), /That recommendation changed or was withdrawn/);
  await assert.rejects(write(domain, { finding: HARNESS, findingVersion: bound.version }, texts(), unasked), SIGNAL_MOVED);
  assert.equal(unasked.sent.length, 0);
  await handle(onPage);
  const again = await store.readAccount(domain);
  assert.deepEqual([signals.standingOutreach(again, today, GRACE).version, signals.standingSignalDraft(again, HARNESS, GRACE).key], [advice.version, bound.key]);
  assert.deepEqual(await last(), [forAdvice.id, forSignal.id]);
  assert.deepEqual(saved(domain).drafts.map((entry) => [entry.id, entry.recommendationKey]), [[forAdvice.id, adviceKey], [forSignal.id, bound.key]]);
});

test('a rep’s own edit of a signal’s draft is saved as that signal’s, word for word, and an edit of a recommendation’s draft as the recommendation’s', async () => {
  const domain = 'edited.example';
  await researched(domain);
  const account = await store.readAccount(domain);
  const bound = signals.standingSignalDraft(account, HARNESS, GRACE);
  const advice = signals.standingOutreach(account, today, GRACE);
  const adviceKey = signals.recommendationKey(signals.savedOutreach(account, GRACE));
  const selection = { finding: HARNESS, findingVersion: bound.version };

  // Grace has a recommendation of her own, about another finding, and a draft for it. Then a draft is
  // written from the harness signal, which is the latest version to her and the one a review shows.
  const forAdvice = await through(domain, { recommendationVersion: advice.version }, [JAVA], FOR_ADVICE);
  const forSignal = await through(domain, selection, [HARNESS]);
  assert.deepEqual([forAdvice.processing, forSignal.processing, forSignal.id], ['written', 'written', 'grace-hopper-v2']);

  // The rep edits the email of the signal's draft. The edit is the signal's next version: under the
  // signal's key, citing the finding first, and with nothing of her recommendation, though she has one.
  // It is saved exactly as the rep wrote it. Nothing in the save can reach Prose: it is handed no way to.
  const body = SIGNAL_BODY.replace('What does reviewing what the agent writes cost the team today?', 'What would make reviewing its output cheaper for the team?');
  const edited = await outreach.saveRevision(domain, { draft: forSignal.id }, { subject: SIGNAL_SUBJECT, body }, { nowMs: today });
  assert.deepEqual([edited.ok, edited.draft, edited.person, edited.finding, edited.findingVersion, edited.recommendationVersion, edited.recommendationKey], [true, 'grace-hopper-v3', GRACE, HARNESS, bound.version, undefined, bound.key]);
  const kept = () => saved(domain).drafts.map((entry) => [entry.id, entry.recommendationKey, entry.findings[0]]);
  assert.deepEqual(kept(), [[forAdvice.id, adviceKey, JAVA], [forSignal.id, bound.key, HARNESS], ['grace-hopper-v3', bound.key, HARNESS]]);
  const version = saved(domain).drafts.at(-1);
  assert.deepEqual([version.email, version.linkedin, version.edited.from, version.written, version.polish], [{ subject: SIGNAL_SUBJECT, body }, SIGNAL_NOTE, forSignal.id, undefined, undefined]);
  // It has copy at once, and it is the rep's: no turn is asked for it and no request is opened.
  const sendable = await outreach.latestDraft(domain, GRACE);
  assert.deepEqual([sendable.ready, sendable.draft.id, sendable.copy], [true, 'grace-hopper-v3', { subject: SIGNAL_SUBJECT, body, linkedin: SIGNAL_NOTE }]);
  assert.deepEqual(saved(domain).requests ?? [], []);
  // Each selection still has its own last draft: the edit is the signal's, and the recommendation's is untouched.
  const from = { finding: HARNESS, version: bound.version };
  const [ofSignal, ofAdvice] = [await outreach.outreachBrief(domain, GRACE, today, undefined, from), await outreach.outreachBrief(domain, GRACE, today, advice.version)];
  assert.deepEqual([ofSignal.lastDraft.id, ofSignal.lastDraft.writtenBy, ofSignal.lastDraft.processing, ofSignal.lastDraft.shown.body, ofAdvice.lastDraft.id], ['grace-hopper-v3', 'the rep, who edited the email themselves', 'edited', body, forAdvice.id]);

  // An edit made from the same review after the first is saved over the rep's own earlier edit, and stays
  // the signal's. One made from a review of an older version is not saved over what came since.
  const quicker = body.replace('cheaper', 'quicker');
  const second = await outreach.saveRevision(domain, { draft: forSignal.id, own: edited.draft }, { subject: SIGNAL_SUBJECT, body: quicker }, { nowMs: today });
  assert.deepEqual([second.ok, second.draft, second.recommendationKey, second.finding], [true, 'grace-hopper-v4', bound.key, HARNESS]);
  const late = await outreach.saveRevision(domain, { draft: forAdvice.id }, { subject: ADVICE_SUBJECT, body: ADVICE_BODY }, { nowMs: today });
  assert.deepEqual([late.ok, late.reason], [false, 'superseded']);

  // The rep then asks the agent for a change. That is a new version and Prose writes it, from the
  // signal's own brief, with the rep's text handed to it as the copy they have.
  const asked = standIn();
  const next = await write(domain, { ...selection, revise: true, direction: 'Make it shorter.' }, texts(), asked);
  assert.deepEqual([next.written, next.id, next.processing, next.copy.body, asked.sent.length], [true, 'grace-hopper-v5', 'written', SIGNAL_BODY, 2]);
  assert.match(asked.sent[0].brief, /THE TEXT THE REP HAS NOW\n[^\n]*\nSubject: Your agent pilot harness\n[^\n]*What would make reviewing its output quicker for the team\?/);
  assert.deepEqual([saved(domain).drafts.at(-1).recommendationKey, saved(domain).drafts.at(-1).written.given.previous, saved(domain).drafts.at(-1).edited], [bound.key, second.draft, undefined]);
  // What Prose wrote is the latest version from the moment it is saved, so an edit made from the
  // earlier review is not saved over it.
  const early = await outreach.saveRevision(domain, { draft: forSignal.id, own: second.draft }, { subject: SIGNAL_SUBJECT, body }, { nowMs: today });
  assert.deepEqual([early.ok, early.reason, (await outreach.latestDraft(domain, GRACE)).draft.id], [false, 'superseded', next.id]);

  // The signal changes. An edit of the draft written from it is not saved, under any selection, and the
  // rep is told it is the signal that moved.
  await store.updateAccount(domain, (held) => void (held.signals.findings.find((entry) => entry.id === HARNESS).sources[0].passage = 'We built an internal harness for the agent pilot, and have since retired it.'));
  const moved = await outreach.saveRevision(domain, { draft: next.id }, { subject: SIGNAL_SUBJECT, body }, { nowMs: today });
  assert.deepEqual([moved.ok, moved.reason, moved.why], [false, 'superseded', 'The signal this draft was written from has changed, so your edit was not saved. Ask for a new draft.']);
  assert.equal(saved(domain).drafts.length, 5);

  // On an account where the latest version to her is the recommendation's, an edit of it is the
  // recommendation's, also while a draft is being written from the signal for the same person. That
  // request counts none of it.
  const other = 'edited-advice.example';
  await researched(other);
  const theirs = await store.readAccount(other);
  const signalKey = signals.standingSignalDraft(theirs, HARNESS, GRACE).key;
  const writing = await outreach.claimDraftRequest(other, GRACE, today, signalKey);
  const first = await through(other, { recommendationVersion: signals.standingOutreach(theirs, today, GRACE).version }, [JAVA], FOR_ADVICE);
  const revised = await outreach.saveRevision(other, { draft: first.id }, { subject: ADVICE_SUBJECT, body: ADVICE_BODY.replace('How are', 'Who decides how') }, { nowMs: today });
  assert.deepEqual([revised.ok, revised.draft, revised.recommendationKey, revised.recommendationVersion, revised.finding, revised.findingVersion], [true, 'grace-hopper-v2', adviceKey, signals.standingOutreach(theirs, today, GRACE).version, undefined, undefined]);
  assert.deepEqual(saved(other).drafts.map((entry) => entry.recommendationKey), [adviceKey, adviceKey]);
  assert.equal(saved(other).drafts.at(-1).email.body, ADVICE_BODY.replace('How are', 'Who decides how'));
  assert.deepEqual(saved(other).requests.find((entry) => entry.id === writing.request.id).drafts, []);
});

test('the route, the tools and the agents carry the signal through, and none of them substitutes another draft', () => {
  // What the account agent is sent names the finding and its version, and says whose draft it is.
  const version = 'a'.repeat(64);
  const asked = outreachRequest('example.com', { person: GRACE, finding: HARNESS, findingVersion: version });
  assert.match(asked, /^The rep asks for outreach drafts for the account example\.com, to the person with key grace-hopper: .* Do not research\./);
  assert.ok(asked.includes(`Pass finding ${HARNESS}, findingVersion ${version} and the selected person to outreach.`));
  assert.match(asked, /Draft from that finding and its own sources\. Do not draft the account’s recommendation or another finding in its place\./);
  assert.doesNotMatch(asked, /recommendationVersion/);
  // A request with no signal reads as it did.
  assert.doesNotMatch(outreachRequest('example.com', { person: GRACE }), /finding/);
  assert.match(outreachRequest('example.com', { person: GRACE, recommendationVersion: version }), /Pass recommendationVersion a{64} and the selected person to outreach\./);

  // The route: a finding needs its person, is admitted only as the account holds it now, and scopes the
  // request by the signal's own key, so it never joins a request for the person's recommendation.
  const channel = text('../agent/channels/outreach.ts');
  assert.match(channel, /const signal = finding \? standingSignalDraft\(account, finding, person\) : undefined;/);
  assert.match(channel, /if \(finding && \(!signal \|\| \(body\?\.findingKey !== undefined && body\.findingKey !== signal\.key\)\)\)\n\s+return json\(\{ ok: false, domain, error: 'The signal changed or was withdrawn\. Reload the account\.' \}, 409\);/);
  assert.match(channel, /const key = signal\?\.key \?\? \(/);
  assert.match(channel, /\.\.\.\(signal \? \{ finding: signal\.finding\.id, findingVersion: signal\.version \} : \{\}\) \}\);/);
  assert.ok(channel.indexOf('standingSignalDraft(account, finding, person)') < channel.indexOf('await claimDraftRequest(domain'), 'the signal is settled before a request is claimed');

  // The tools take the finding and its version: the brief is asked with both, and so is the write, which
  // hands its whole input to the library. The write takes no copy, for a signal as for anything else.
  assert.deepEqual(Object.keys(outreachTools.read_brief.inputSchema.shape), ['domain', 'recommendationVersion', 'person', 'finding', 'findingVersion']);
  const fields = Object.keys(outreachTools.write_draft.inputSchema.shape);
  assert.ok(fields.includes('finding') && fields.includes('findingVersion') && !fields.includes('proof'));
  const input = { domain: 'example.com', person: GRACE, capabilities: [WHAT] };
  assert.deepEqual([outreachTools.write_draft.inputSchema.safeParse({ ...input, finding: HARNESS, findingVersion: version }).success, outreachTools.write_draft.inputSchema.safeParse({ ...input, finding: HARNESS, findingVersion: 'latest' }).success], [true, false]);
  assert.match(text('../agent/subagents/outreach/tools/read_brief.ts'), /outreachBrief\(domain, person, Date\.now\(\), recommendationVersion, finding \|\| findingVersion \? \{ finding: finding \?\? '', version: findingVersion \?\? '' \} : undefined\)/);
  assert.match(text('../agent/subagents/outreach/tools/write_draft.ts'), /execute: \(\{ domain, \.\.\.draft \}, ctx\) => writeDraft\(domain, draft, /);
  assert.match(outreachTools.write_draft.description, /pass `finding` and `findingVersion` and no `recommendationVersion`: the brief then holds that one finding with its own sources, no other finding and nothing of the recommendation/);
  // Both agents are told that the draft is the signal's own.
  assert.match(text('../agent/instructions.md'), /Delegate the person’s key, the finding and findingVersion to `outreach`, and nothing about the recommendation\. That draft is the signal’s own: never substitute the recommended outreach, the strongest finding or an earlier draft to the same person for it\./);
  const guide = text('../agent/subagents/outreach/instructions.md');
  assert.match(guide, /When you were given a finding and a findingVersion, the rep asked for a draft from that one signal: pass both with the person’s key, and no recommendationVersion\./);
  assert.match(guide, /For a selected signal pass its `finding` and `findingVersion`, with no recommendationVersion and no `findings`\./);
  assert.match(guide, /The version is that signal’s own: with `revise`, the copy handed on is the last one written from that signal to that person, never a draft written for the person in general or for a recommendation\./);
});
