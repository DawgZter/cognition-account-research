// A draft asked for from one signal, against saved records. A rep can press “Draft outreach” on any signal
// the page lists, and what comes back is that signal's draft: written from that finding as it reads now,
// to the person named, and never the account's recommended outreach, the strongest finding's, another
// signal's, or one written from an earlier wording of this one. These tests hold that end to end on the
// agent's side: the key a draft is scoped by, the request, the brief, the save, the revision and the send.
// Nothing here reaches a provider: accounts are written straight to a temporary store and Prose is not set
// up, so a saved version is one Prose was never asked about, which is all these tests need of it.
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
const { outreachRequest, outreachTools, revisionRequest } = await import('../lib/outreach-tools.ts');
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
// Copy that opens on the post and states no figure and no day.
const copy = (over = {}) => ({
  person: GRACE,
  findings: [HARNESS],
  email: { subject: 'Your agent pilot harness', body: 'Grace, you wrote that your team built an internal harness for the agent pilot. What does reviewing what the agent writes cost the team today?' },
  linkedin: 'Grace, you wrote that your team built an internal harness for the agent pilot. What does reviewing its output cost you today?',
  ...over,
});
const save = (domain, over) => outreach.saveDraft(domain, copy(over), { knowledge: [], nowMs: today });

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

test('a draft asked for from a signal that does not lead is that signal’s, from the request to the saved version', async () => {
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

  // The brief is the signal's: it leads, it is the one marked, the account's recommendation is not in it,
  // and the only request in it is the one made from the signal.
  const from = { finding: HARNESS, version: bound.version };
  const brief = await outreach.outreachBrief(domain, GRACE, today, undefined, from);
  assert.equal(brief.ready, true);
  assert.deepEqual([brief.contact.key, brief.recommended, brief.signal.finding, brief.signal.version], [GRACE, undefined, HARNESS, bound.version]);
  assert.match(brief.signal.read, /The rep asked for a draft from this one signal\..*Do not draft the account’s recommendation, the strongest finding or a general pitch in its place\./);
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

  // The save: the version says which signal, and the finding cited first has to be it. A draft that opens
  // on the recommended finding, one that names the recommendation as well, and one saved with no
  // selection while only selected requests are open are each refused.
  await assert.rejects(save(domain, { findingVersion: bound.version, findings: [JAVA, HARNESS] }), /has to open on that signal as it reads now/);
  await assert.rejects(save(domain, { findingVersion: bound.version, recommendationVersion: advice.version }), /opening finding must be one cited by the selected recommendation|has to open on that signal/);
  await assert.rejects(save(domain, { findingVersion: advice.version }), /has to open on that signal as it reads now/);
  await assert.rejects(save(domain, { person: ADA, findingVersion: bound.version, email: { subject: 'Your agent pilot harness', body: copy().email.body.replace('Grace, you wrote', 'Ada, Grace wrote') }, linkedin: copy().linkedin.replace('Grace, you wrote', 'Ada, Grace wrote') }), /has to open on that signal as it reads now/);
  await outreach.closeRequests(domain, [plain.request.id], { outcome: 'cancelled' });
  await assert.rejects(save(domain), /selects a recommendation or one signal/);

  const written = await save(domain, { findingVersion: bound.version });
  assert.deepEqual([written.saved, written.findings, written.to.name, written.recommendationKey], [true, [HARNESS], 'Grace Hopper', undefined]);
  const version = saved(domain).drafts.at(-1);
  assert.deepEqual([version.id, version.person, version.recommendationKey, version.findings], [written.id, GRACE, bound.key, [HARNESS]]);
  // It is counted for the request made from the signal and for no other.
  const listed = (id) => saved(domain).requests.find((entry) => entry.id === id).drafts;
  assert.deepEqual([listed(fromSignal.request.id), listed(recommended.request.id), listed(plain.request.id)], [[written.id], [], []]);
  // It is the last draft in the signal's brief, and in nobody else's selection.
  assert.equal((await outreach.outreachBrief(domain, GRACE, today, undefined, from)).lastDraft.id, written.id);
  assert.equal((await outreach.outreachBrief(domain, GRACE, today, advice.version)).lastDraft, undefined);
  const ada = signals.standingSignalDraft(account, HARNESS, ADA);
  const adaBrief = await outreach.outreachBrief(domain, ADA, today, undefined, { finding: HARNESS, version: ada.version });
  assert.deepEqual([adaBrief.ready, adaBrief.contact.key, adaBrief.lastDraft], [true, ADA, undefined]);
  // The finding names Grace and its one source is hers. A rep can still ask for its draft to Ada, and
  // the brief then says the record ties Ada to none of it, so nothing is written as if it did. Grace's
  // own brief says no such thing.
  assert.match(adaBrief.signal.read, /The record does not name this person in the finding, and none of its sources is theirs: the rep chose them for it\..*Do not write that they said it, own it, lead it or work on it/);
  assert.doesNotMatch(brief.signal.read, /the rep chose them/);

  // A version written for the recommendation afterwards does not become the signal's, nor the other way.
  const forAdvice = await save(domain, { recommendationVersion: advice.version, findings: [JAVA], email: { subject: 'The remaining Java 8 services', body: 'Grace, your engineering blog says every Java 8 service is being retired this year. How are the remaining services staffed?' }, linkedin: 'Grace, your engineering blog says every Java 8 service is being retired this year. How are the remaining ones staffed?' });
  assert.equal(saved(domain).drafts.at(-1).recommendationKey, adviceKey);
  assert.equal((await outreach.outreachBrief(domain, GRACE, today, undefined, from)).lastDraft.id, written.id);
  assert.equal((await outreach.outreachBrief(domain, GRACE, today, advice.version)).lastDraft.id, forAdvice.id);
});

test('a draft written from a signal is that signal’s only while the signal reads as it did', async () => {
  const domain = 'revised.example';
  await researched(domain);
  const before = signals.standingSignalDraft(await store.readAccount(domain), HARNESS, GRACE);
  const from = { finding: HARNESS, version: before.version };
  await outreach.claimDraftRequest(domain, GRACE, today, before.key);
  const written = await outreach.saveDraft(domain, copy({ findingVersion: before.version }), { knowledge: [], nowMs: today, prose: echo() });
  assert.equal((await outreach.outreachReadback(domain)).drafts[0].copy.body, written.copy.body);

  // A refresh confirms the finding as it was: the same key, and the version stands.
  await store.updateAccount(domain, (account) => {
    const held = account.signals.findings.find((entry) => entry.id === HARNESS);
    Object.assign(held, { confirmedAt: '2026-12-08T00:00:00.000Z', runId: 'later' });
    held.sources[0].readAt = '2026-12-08T00:00:00.000Z';
  });
  assert.equal(signals.standingSignalDraft(await store.readAccount(domain), HARNESS, GRACE).key, before.key);
  assert.equal((await outreach.outreachBrief(domain, GRACE, today, undefined, from)).lastDraft.id, written.id);

  // The research publishes the finding again with what a later post says. The page now shows another
  // passage, so the version written from the earlier one is no longer this signal's draft: its brief is
  // refused, nothing more is saved or revised under it, and it is not sent.
  await store.updateAccount(domain, (account) => {
    const held = account.signals.findings.find((entry) => entry.id === HARNESS);
    held.summary = 'A later post says the harness was retired.';
    held.sources[0].passage = 'We built an internal harness for the agent pilot, and have since retired it.';
  });
  const after = signals.standingSignalDraft(await store.readAccount(domain), HARNESS, GRACE);
  assert.notEqual(after.key, before.key);
  assert.deepEqual([(await outreach.outreachBrief(domain, GRACE, today, undefined, from)).ready], [false]);
  await assert.rejects(save(domain, { findingVersion: before.version }), /has to open on that signal as it reads now/);
  await assert.rejects(outreach.polishDraft(domain, GRACE, {}, today, written.id), /The signal this copy was written from changed or was withdrawn/);
  await assert.rejects(outreach.reviewPolish(domain, GRACE, {}, today, written.id), /The signal this copy was written from changed or was withdrawn/);
  const stale = await outreach.latestDraft(domain, GRACE);
  assert.deepEqual([stale.ready, /^The latest draft to Grace Hopper is not sent\. It was written from a signal that has since changed or been withdrawn\./.test(stale.note)], [false, true]);
  const [historical] = (await outreach.outreachReadback(domain)).drafts;
  assert.deepEqual([historical.id, historical.copy], [written.id, undefined]);
  assert.match(historical.replaced, /signal/);
  // The signal as it reads now starts from nothing: no earlier copy is handed to its brief.
  const next = await outreach.outreachBrief(domain, GRACE, today, undefined, { finding: HARNESS, version: after.version });
  assert.deepEqual([next.ready, next.lastDraft, next.findings[0].sources[0].passage], [true, undefined, 'We built an internal harness for the agent pilot, and have since retired it.']);
  // Nothing was deleted or rewritten for any of this.
  assert.deepEqual(saved(domain).drafts.map((entry) => [entry.id, entry.recommendationKey]), [[written.id, before.key]]);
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

  // One version is saved for each, under its own key.
  await outreach.claimDraftRequest(domain, GRACE, today, adviceKey);
  await outreach.claimDraftRequest(domain, GRACE, today, bound.key);
  const saveReviewed = (input) => outreach.saveDraft(domain, copy(input), { knowledge: [], nowMs: today, prose: echo() });
  const forAdvice = await saveReviewed({ recommendationVersion: advice.version, findings: [JAVA], email: { subject: 'The remaining Java 8 services', body: 'Grace, your engineering blog says every Java 8 service is being retired this year. How are the remaining services staffed?' }, linkedin: 'Grace, your engineering blog says every Java 8 service is being retired this year. How are the remaining ones staffed?' });
  const forSignal = await saveReviewed({ findingVersion: bound.version });
  assert.deepEqual(saved(domain).drafts.map((entry) => [entry.id, entry.recommendationKey]), [[forAdvice.id, adviceKey], [forSignal.id, bound.key]]);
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
  await handle(onPage);
  const again = await store.readAccount(domain);
  assert.deepEqual([signals.standingOutreach(again, today, GRACE).version, signals.standingSignalDraft(again, HARNESS, GRACE).key], [advice.version, bound.key]);
  assert.deepEqual(await last(), [forAdvice.id, forSignal.id]);
  assert.deepEqual(saved(domain).drafts.map((entry) => [entry.id, entry.recommendationKey]), [[forAdvice.id, adviceKey], [forSignal.id, bound.key]]);
});

// Prose, as a function that returns each text as it was sent, so a version comes through as written.
const echo = () => ({ env: { PROSE_API_KEY: 'test-key' }, http: async (_url, init) => Response.json({ choices: [{ message: { content: JSON.parse(init.body).messages[1].content } }] }) });

test('a rep’s own edit of a signal’s draft is saved as that signal’s, and an edit of a recommendation’s draft as the recommendation’s', async () => {
  const domain = 'edited.example';
  await researched(domain);
  const through = { knowledge: [], nowMs: today, prose: echo() };
  const account = await store.readAccount(domain);
  const bound = signals.standingSignalDraft(account, HARNESS, GRACE);
  const advice = signals.standingOutreach(account, today, GRACE);
  const adviceKey = signals.recommendationKey(signals.savedOutreach(account, GRACE));
  const forAdviceCopy = { recommendationVersion: advice.version, findings: [JAVA], email: { subject: 'The remaining Java 8 services', body: 'Grace, your engineering blog says every Java 8 service is being retired this year. How are the remaining services staffed?' }, linkedin: 'Grace, your engineering blog says every Java 8 service is being retired this year. How are the remaining ones staffed?' };

  // Grace has a recommendation of her own, about another finding, and a draft for it. Then a draft is
  // written from the harness signal, which is the latest version to her and the one a review shows.
  const forAdvice = await outreach.saveDraft(domain, copy(forAdviceCopy), through);
  const forSignal = await outreach.saveDraft(domain, copy({ findingVersion: bound.version }), through);
  assert.deepEqual([forAdvice.processing, forSignal.processing, forSignal.id], ['kept', 'kept', 'grace-hopper-v2']);

  // The rep edits the email of the signal's draft. The edit is the signal's next version: under the
  // signal's key, citing the finding first, and with nothing of her recommendation, though she has one.
  // The turn that reviews it is asked for by the finding and its version.
  const body = copy().email.body.replace('What does reviewing what the agent writes cost the team today?', 'What would make reviewing its output cheaper for the team?');
  const edited = await outreach.saveRevision(domain, { draft: forSignal.id }, { subject: 'Your agent pilot harness', body }, { nowMs: today, prose: echo() });
  assert.deepEqual([edited.ok, edited.draft, edited.person, edited.finding, edited.findingVersion, edited.recommendationVersion, edited.recommendationKey, edited.ready], [true, 'grace-hopper-v3', GRACE, HARNESS, bound.version, undefined, bound.key, true]);
  const kept = () => saved(domain).drafts.map((entry) => [entry.id, entry.recommendationKey, entry.findings[0]]);
  assert.deepEqual(kept(), [[forAdvice.id, adviceKey, JAVA], [forSignal.id, bound.key, HARNESS], ['grace-hopper-v3', bound.key, HARNESS]]);
  assert.equal(saved(domain).drafts.at(-1).email.body, body);
  const asks = revisionRequest(domain, { person: GRACE, draft: edited.draft, finding: edited.finding, findingVersion: edited.findingVersion });
  assert.ok(asks.includes(`pass finding ${HARNESS} and findingVersion ${bound.version} with the person, and nothing about the recommendation.`));
  assert.doesNotMatch(asks, /recommendationVersion/);
  // A revision with no signal reads as it did.
  assert.match(revisionRequest(domain, { person: GRACE, draft: 'grace-hopper-v1', recommendationVersion: advice.version }), new RegExp(` Pass recommendationVersion ${advice.version} with the person\\.`));
  assert.doesNotMatch(revisionRequest(domain, { person: GRACE, draft: 'grace-hopper-v1' }), /finding|recommendationVersion/);
  // Each selection still has its own last draft: the edit is the signal's, and the recommendation's is untouched.
  const from = { finding: HARNESS, version: bound.version };
  assert.deepEqual([(await outreach.outreachBrief(domain, GRACE, today, undefined, from)).lastDraft.id, (await outreach.outreachBrief(domain, GRACE, today, advice.version)).lastDraft.id], ['grace-hopper-v3', forAdvice.id]);

  // An edit made from the same review after the first is saved over the rep's own earlier edit, and stays
  // the signal's. One made from a review of an older version is not saved over what came since.
  const second = await outreach.saveRevision(domain, { draft: forSignal.id, own: edited.draft }, { subject: 'Your agent pilot harness', body: body.replace('cheaper', 'quicker') }, { nowMs: today, prose: echo() });
  assert.deepEqual([second.ok, second.draft, second.recommendationKey, second.finding], [true, 'grace-hopper-v4', bound.key, HARNESS]);
  const late = await outreach.saveRevision(domain, { draft: forAdvice.id }, { subject: 'The remaining Java 8 services', body: forAdviceCopy.email.body }, { nowMs: today, prose: echo() });
  assert.deepEqual([late.ok, late.reason], [false, 'superseded']);

  // The signal changes. An edit of the draft written from it is not saved, under any selection, and the
  // rep is told it is the signal that moved.
  await store.updateAccount(domain, (held) => void (held.signals.findings.find((entry) => entry.id === HARNESS).sources[0].passage = 'We built an internal harness for the agent pilot, and have since retired it.'));
  const moved = await outreach.saveRevision(domain, { draft: second.draft }, { subject: 'Your agent pilot harness', body }, { nowMs: today, prose: echo() });
  assert.deepEqual([moved.ok, moved.reason, moved.why], [false, 'superseded', 'The signal this draft was written from has changed, so your edit was not saved. Ask for a new draft.']);
  assert.equal(saved(domain).drafts.length, 4);

  // On an account where the latest version to her is the recommendation's, an edit of it is the
  // recommendation's, also while a draft is being written from the signal for the same person. That
  // request counts none of it.
  const other = 'edited-advice.example';
  await researched(other);
  const theirs = await store.readAccount(other);
  const signalKey = signals.standingSignalDraft(theirs, HARNESS, GRACE).key;
  const writing = await outreach.claimDraftRequest(other, GRACE, today, signalKey);
  const first = await outreach.saveDraft(other, copy({ ...forAdviceCopy, recommendationVersion: signals.standingOutreach(theirs, today, GRACE).version }), through);
  const revised = await outreach.saveRevision(other, { draft: first.id }, { subject: 'The remaining Java 8 services', body: forAdviceCopy.email.body.replace('How are', 'Who decides how') }, { nowMs: today, prose: echo() });
  assert.deepEqual([revised.ok, revised.draft, revised.recommendationKey, revised.recommendationVersion, revised.finding, revised.findingVersion], [true, 'grace-hopper-v2', adviceKey, signals.standingOutreach(theirs, today, GRACE).version, undefined, undefined]);
  assert.deepEqual(saved(other).drafts.map((entry) => entry.recommendationKey), [adviceKey, adviceKey]);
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

  // The tools take the finding and its version, and the brief is asked with both.
  assert.deepEqual(Object.keys(outreachTools.read_brief.inputSchema.shape), ['domain', 'recommendationVersion', 'person', 'finding', 'findingVersion']);
  assert.ok(Object.keys(outreachTools.save_draft.inputSchema.shape).includes('findingVersion'));
  assert.match(text('../agent/subagents/outreach/tools/read_brief.ts'), /outreachBrief\(domain, person, Date\.now\(\), recommendationVersion, finding \|\| findingVersion \? \{ finding: finding \?\? '', version: findingVersion \?\? '' \} : undefined\)/);
  // Both agents are told that the draft is the signal's own.
  assert.match(text('../agent/instructions.md'), /Delegate the person’s key, the finding and findingVersion to `outreach`, and nothing about the recommendation\. That draft is the signal’s own: never substitute the recommended outreach, the strongest finding or an earlier draft to the same person for it\./);
  const guide = text('../agent/subagents/outreach/instructions.md');
  assert.match(guide, /When you were given a finding and a findingVersion, the rep asked for a draft from that one signal: pass both with the person’s key, and no recommendationVersion\./);
  assert.match(guide, /For a selected signal pass `findingVersion` and put that finding first\./);
});
