// The second suggestion beside the recommended outreach, against saved records. Nothing here reaches a
// provider or a model: accounts are written straight to a temporary store, and Prose is a replaced request.
//
// What is held: one recommendation is the normal case, and a second suggestion is recorded only beside
// the recommendation of the same run, for somebody else, on a finding of its own. The two are one reading
// of the account, so recording the recommendation again withdraws a second suggestion that is not this
// run's or no longer stands beside it. Each is drafted on its own key, and a draft written for a
// suggestion that was withdrawn answers to nothing until the same suggestion is recorded again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const agentDir = fileURLToPath(new URL('../agent/', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'RESEARCH_MODEL', 'PROSE_API_KEY', 'PROSE_API_URL', 'PROSE_MODEL']) delete process.env[name];
Object.assign(process.env, { ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'outreach-second-test-')), 'accounts') });

const store = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const signals = await import('../lib/signals.ts');
const outreach = await import('../lib/outreach.ts');
const { signalTools, secondOutreachTool } = await import('../lib/signal-tools.ts');

// ---------------------------------------------------------------- Stand-in records
const at = '2026-12-01T00:00:00.000Z';
const person = (key, name, title, over = {}) => ({ key, name, firstName: name.split(' ')[0], lastName: name.split(' ').slice(1).join(' '), title, source: 'test', foundBy: [], evidence: { role: [], company: [], identity: [] }, observedAt: at, publishedAt: at, email: { status: 'skipped' }, phone: { status: 'skipped' }, ...over });
const JAVA = 'platform-is-retiring-its-java-8-services';
const QUEUE = 'review-queue-tripled-this-year';
const finding = (id, title, summary, url, passage) => ({
  id,
  title,
  summary,
  kind: 'Workload',
  strength: 'moderate',
  people: [],
  team: 'Platform',
  sources: [{ url, canonical: url.replace('https://', ''), publisher: 'example.com', date: '2026-03-02', passage, relation: 'company_engineering', supports: summary, readAt: at }],
  recordedAt: at,
  confirmedAt: at,
  runId: 'run',
});
const FINDINGS = [
  finding(JAVA, 'Platform is retiring its Java 8 services', 'The engineering blog gives every Java 8 service a retirement date.', 'https://example.com/engineering/retiring-java-8', 'We are retiring every Java 8 service this year.'),
  finding(QUEUE, 'Review queue tripled this year', 'A staff engineer says the review queue tripled this year.', 'https://example.com/engineering/review-queue', 'Our review queue tripled this year.'),
];
const admit = async (domain) => assert.equal((await research.admitRun(domain, (kind) => store.newRun(kind, 'agent', 'test model'), 900_000)).admitted, true);
// A researched account whose run is still open: two published people, one who is not, and two findings.
async function opened(domain) {
  await admit(domain);
  await store.updateAccount(domain, (account) => {
    account.identity = { status: 'resolved', source: 'test', name: 'Example Systems', industry: 'Software', headcount: 1200 };
    account.people = {
      'ada-lovelace': person('ada-lovelace', 'Ada Lovelace', 'VP Engineering'),
      'grace-hopper': person('grace-hopper', 'Grace Hopper', 'Head of Platform'),
      'alan-turing': person('alan-turing', 'Alan Turing', 'Staff Engineer', { publishedAt: undefined }),
    };
    account.signals = { status: 'available', runId: account.run.id, startedAt: account.run.startedAt, findings: structuredClone(FINDINGS), tools: [], orgs: [] };
  });
}
const FIRST = { person: 'ada-lovelace', message: 'Ada leads engineering. Ask her how the last Java 8 services are staffed.', findings: [JAVA] };
const SECOND = { person: 'grace-hopper', message: 'Grace wrote that the review queue tripled. Ask her what a trial would have to show.', findings: [QUEUE] };
// Prose answers with the words it was sent, so each version saved here comes through as it was written.
const PROSE = { env: { PROSE_API_KEY: 'test-key' }, http: async (_url, init) => Response.json({ choices: [{ message: { content: JSON.parse(init.body).messages[1].content } }] }) };
const TO_ADA = {
  person: 'ada-lovelace',
  email: { subject: 'Java 8 retirement', body: 'Ada, your engineering blog says the platform team is retiring every Java 8 service. Would it help to see how other teams hand the remaining upgrades to Devin?' },
  linkedin: 'Ada, your post on retiring every Java 8 service stood out. Would value connecting.',
  findings: [JAVA],
};
const TO_GRACE = {
  person: 'grace-hopper',
  email: { subject: 'Review queue this year', body: 'Grace, your engineering blog says the review queue tripled this year. Would it be worth seeing whether Devin could take the first pass on those reviews?' },
  linkedin: 'Grace, your note that the review queue tripled this year stood out. Would value connecting.',
  findings: [QUEUE],
};

test('a second suggestion is recorded only beside this run’s recommendation, for somebody else, on a finding of its own', async () => {
  const domain = 'two-angles.example';
  await opened(domain);
  const none = async () => assert.equal((await store.readAccount(domain)).additionalOutreach, undefined);

  // Not before the recommendation: it never stands alone, and never leads.
  await assert.rejects(signals.recommendSecondOutreach(domain, SECOND), /stands beside the recommendation this run recorded/);
  // One recommendation is the normal case, and it is recorded and answered exactly as it was.
  assert.deepEqual(await signals.recommendOutreach(domain, FIRST), { recorded: true, person: 'ada-lovelace', findings: [JAVA] });
  await none();

  // The recommended person again, the same evidence put to somebody else, nothing to cite, someone who
  // is not on the page, a finding the account does not hold, and a message in place of a note.
  await assert.rejects(signals.recommendSecondOutreach(domain, { ...SECOND, person: 'ada-lovelace' }), /Ada Lovelace is already the recommended contact/);
  await assert.rejects(signals.recommendSecondOutreach(domain, { ...SECOND, findings: [JAVA] }), /at least one published finding that the recommendation does not cite/);
  await assert.rejects(signals.recommendSecondOutreach(domain, { ...SECOND, findings: [] }), /at least one published finding that the recommendation does not cite/);
  await assert.rejects(signals.recommendSecondOutreach(domain, { ...SECOND, person: 'alan-turing' }), /is not a published person/);
  await assert.rejects(signals.recommendSecondOutreach(domain, { ...SECOND, findings: ['invented'] }), /Not published findings: invented/);
  await assert.rejects(signals.recommendSecondOutreach(domain, { ...SECOND, message: 'Hi Grace, I saw your post about the review queue and wanted to reach out.' }), /not a message to send/);
  await none();

  // Another person, on a finding the recommendation does not cite. It is saved beside the recommendation,
  // in the same shape, and the recommendation is as it was.
  assert.deepEqual(await signals.recommendSecondOutreach(domain, SECOND), { recorded: true, second: true, person: 'grace-hopper', beside: 'ada-lovelace', findings: [QUEUE] });
  const account = await store.readAccount(domain);
  assert.deepEqual([account.outreach.person, account.outreach.message, account.additionalOutreach.map((entry) => [entry.person, entry.message, entry.findings, entry.runId === account.run.id])], ['ada-lovelace', FIRST.message, [['grace-hopper', SECOND.message, [QUEUE], true]]]);

  // Calling it again replaces it: there is one, and never a third.
  const reworded = { ...SECOND, message: 'Grace runs the platform team. Ask her who reviews what the queue holds.', findings: [QUEUE, JAVA] };
  await signals.recommendSecondOutreach(domain, reworded);
  assert.deepEqual((await store.readAccount(domain)).additionalOutreach.map((entry) => entry.message), [reworded.message]);

  // Recording the recommendation again in the same run keeps it while it still stands beside the new one.
  const again = await signals.recommendOutreach(domain, { ...FIRST, message: 'Ada leads engineering. Ask her who owns the last Java 8 services.' });
  assert.deepEqual([again.secondWithdrawn, again.secondNote, (await store.readAccount(domain)).additionalOutreach.length], [undefined, undefined, 1]);
  // Once the recommendation cites everything it does, it is one recommendation and a second name. It is
  // withdrawn, and the answer hands back what it said.
  const merged = await signals.recommendOutreach(domain, { ...FIRST, findings: [JAVA, QUEUE] });
  assert.deepEqual(merged.secondWithdrawn, [{ person: 'grace-hopper', message: reworded.message, findings: [QUEUE, JAVA] }]);
  assert.match(merged.secondNote, /is withdrawn with it/);
  await none();
  // So is one that names the person who is now the recommended one.
  await signals.recommendOutreach(domain, FIRST);
  await signals.recommendSecondOutreach(domain, SECOND);
  const moved = await signals.recommendOutreach(domain, { person: 'grace-hopper', message: 'Grace runs the platform team. Ask her how the last Java 8 services are staffed.', findings: [JAVA] });
  assert.deepEqual(moved.secondWithdrawn.map((entry) => entry.person), ['grace-hopper']);
  await none();

  // The tool takes what the recommendation takes, and has to cite a finding. The recommendation's own
  // tool is unchanged.
  assert.deepEqual(Object.keys(secondOutreachTool.inputSchema.shape), Object.keys(signalTools.recommend_outreach.inputSchema.shape));
  const asked = { domain, ...SECOND };
  assert.equal(secondOutreachTool.inputSchema.safeParse(asked).success, true);
  for (const bad of [{ ...asked, findings: [] }, { ...asked, findings: undefined }, { ...asked, message: 'x'.repeat(361) }]) assert.equal(secondOutreachTool.inputSchema.safeParse(bad).success, false);
  assert.equal(signalTools.recommend_outreach.inputSchema.safeParse({ domain, ...FIRST, findings: undefined }).success, true);
  assert.ok(existsSync(join(agentDir, 'tools', 'recommend_second_outreach.ts')));
  // What the account agent is told: one is the normal case, and a second is never a fallback.
  const root = readFileSync(join(agentDir, 'instructions.md'), 'utf8');
  assert.match(root, /One recommendation is the normal case\. Only when the evidence points at a second person for a different reason, add `recommend_second_outreach` after it/);
  assert.match(root, /Never add a second suggestion to cover a role, to give the rep a fallback contact, or because the buying group is large/);
  assert.match(secondOutreachTool.description, /One recommendation is the normal case and most accounts end with one/);
});

test('each recommendation is drafted on its own key, and a draft for a withdrawn suggestion answers to nothing', async () => {
  const domain = 'two-drafts.example';
  await opened(domain);
  await signals.recommendOutreach(domain, FIRST);
  await signals.recommendSecondOutreach(domain, SECOND);
  await research.settleRun(domain, 'completed');

  // The account agent reads both back, each with a version of its own: what a rep's selection carries.
  const review = await research.reviewAccount(domain);
  assert.deepEqual([review.outreach.person, review.outreach.recordedInThisRun, review.additionalOutreach.map((entry) => [entry.person, entry.message, entry.findings, entry.recordedInThisRun])], ['ada-lovelace', true, [['grace-hopper', SECOND.message, [QUEUE], true]]]);
  const [adaVersion, graceVersion] = [review.outreach.version, review.additionalOutreach[0].version];
  assert.ok(adaVersion && graceVersion && adaVersion !== graceVersion);

  // The brief for the second suggestion is its own person, note and finding. Its version selects nobody else.
  const brief = await outreach.outreachBrief(domain, 'grace-hopper', Date.now(), graceVersion);
  assert.deepEqual([brief.ready, brief.contact.key, brief.recommended.message, brief.findings[0].id, brief.findings[0].selected], [true, 'grace-hopper', SECOND.message, QUEUE, true]);
  assert.equal((await outreach.outreachBrief(domain, 'ada-lovelace', Date.now(), graceVersion)).ready, false);

  // A draft for one opens on that one's finding, and is saved with that one's key.
  const write = (draft) => outreach.saveDraft(domain, draft, { knowledge: [], prose: PROSE });
  await assert.rejects(write({ ...TO_GRACE, findings: [JAVA], recommendationVersion: graceVersion }), /opening finding must be one cited by the selected recommendation/);
  await assert.rejects(write({ ...TO_ADA, recommendationVersion: graceVersion }), /changed or was withdrawn/);
  const toAda = await write({ ...TO_ADA, recommendationVersion: adaVersion });
  const toGrace = await write({ ...TO_GRACE, recommendationVersion: graceVersion });
  assert.deepEqual([toAda.id, toAda.processing, toGrace.id, toGrace.processing], ['ada-lovelace-v1', 'kept', 'grace-hopper-v1', 'kept']);
  const saved = () => JSON.parse(readFileSync(join(process.env.ACCOUNT_STORE_DIR, 'outreach', domain + '.json'), 'utf8')).drafts;
  const record = await store.readAccount(domain);
  const keys = [signals.recommendationKey(record.outreach), signals.recommendationKey(record.additionalOutreach[0])];
  assert.notEqual(keys[0], keys[1]);
  assert.deepEqual(saved().map((entry) => [entry.id, entry.recommendationKey]), [['ada-lovelace-v1', keys[0]], ['grace-hopper-v1', keys[1]]]);
  // What sending would read for each person: the version, or why there is none.
  const sendable = async (who) => {
    const found = await outreach.latestDraft(domain, who);
    return found.ready ? found.draft.id : 'replaced' in found ? 'replaced ' + found.replaced : 'not ready';
  };
  assert.deepEqual([await sendable('ada-lovelace'), await sendable('grace-hopper')], ['ada-lovelace-v1', 'grace-hopper-v1']);

  // A refresh. Until the recommendation is recorded again, both stand as the earlier run left them.
  await admit(domain);
  assert.deepEqual([await sendable('ada-lovelace'), await sendable('grace-hopper')], ['ada-lovelace-v1', 'grace-hopper-v1']);
  // Recorded again in the same words, the recommendation keeps its key and its draft. The second
  // suggestion was the earlier run's reading: it is withdrawn with it, and the answer hands it back.
  const again = await signals.recommendOutreach(domain, FIRST);
  assert.deepEqual(again.secondWithdrawn, [{ person: 'grace-hopper', message: SECOND.message, findings: [QUEUE] }]);
  assert.equal((await store.readAccount(domain)).additionalOutreach, undefined);
  assert.deepEqual([await sendable('ada-lovelace'), await sendable('grace-hopper')], ['ada-lovelace-v1', 'replaced grace-hopper-v1']);

  // The draft written for it is kept and answers to nothing: its version selects no brief, it is not the
  // last draft of a request that selects nothing, it is not revised, and it is listed without copy.
  assert.equal((await outreach.outreachBrief(domain, 'grace-hopper', Date.now(), graceVersion)).ready, false);
  const unselected = await outreach.outreachBrief(domain, 'grace-hopper');
  assert.deepEqual([unselected.ready, unselected.recommended, unselected.lastDraft], [true, undefined, undefined]);
  await assert.rejects(outreach.polishDraft(domain, 'grace-hopper', PROSE, undefined, toGrace.id), /recommendation changed/);
  await assert.rejects(outreach.polishDraft(domain, 'grace-hopper', PROSE), /No draft is saved for “grace-hopper”/);
  const listed = (await outreach.outreachReadback(domain)).drafts.map((entry) => [entry.id, typeof entry.replaced, typeof entry.copy]);
  assert.deepEqual(listed, [['grace-hopper-v1', 'string', 'undefined'], ['ada-lovelace-v1', 'undefined', 'object']]);
  assert.deepEqual(saved().map((entry) => entry.id), ['ada-lovelace-v1', 'grace-hopper-v1'], 'nothing is deleted for this');

  // A rep can still ask for a draft to Grace with no recommendation selected, and that one is sent.
  const own = await write(TO_GRACE);
  assert.deepEqual([own.id, saved().at(-1).recommendationKey, await sendable('grace-hopper')], ['grace-hopper-v2', undefined, 'grace-hopper-v2']);

  // This run records the same suggestion again, as it was. It has the same version, and the draft written
  // for it answers to it again: selected, it is that draft and not the later one nobody selected it for.
  assert.equal((await signals.recommendSecondOutreach(domain, SECOND)).recorded, true);
  const back = await outreach.outreachBrief(domain, 'grace-hopper', Date.now(), graceVersion);
  assert.deepEqual([back.ready, back.lastDraft.id, (await outreach.outreachBrief(domain, 'grace-hopper')).lastDraft.id], [true, 'grace-hopper-v1', 'grace-hopper-v2']);
});

test('a saved list is read for the suggestions it holds: one to a person, and none for the recommended one', async () => {
  const domain = 'kept-list.example';
  await opened(domain);
  await signals.recommendOutreach(domain, FIRST);
  await research.settleRun(domain, 'completed');
  // A list as a record can hold it: an empty entry, one with no note, one for the recommended person,
  // the suggestion itself, and a second entry for the same person.
  const kept = { person: 'grace-hopper', message: SECOND.message, findings: [QUEUE], at, runId: 'an-earlier-run' };
  await store.updateAccount(domain, (account) => void (account.additionalOutreach = [null, { person: 'grace-hopper' }, { ...kept, person: 'ada-lovelace' }, kept, { ...kept, message: 'A later note for Grace that nothing reads.' }]));
  const account = await store.readAccount(domain);
  assert.deepEqual(signals.additionalOf(account).map((entry) => entry.person), ['ada-lovelace', 'grace-hopper', 'grace-hopper']);
  // The recommended person's recommendation is the recommended one. Somebody else's is the first that names them.
  assert.deepEqual([signals.savedOutreach(account).message, signals.savedOutreach(account, 'ada-lovelace').message, signals.savedOutreach(account, 'grace-hopper').message], [FIRST.message, FIRST.message, kept.message]);
  assert.deepEqual([signals.standingKey(account, 'grace-hopper'), signals.standingKey(account, 'alan-turing')], [signals.recommendationKey(kept), undefined]);
  // The account agent is shown one second suggestion, said to be an earlier run's, and the brief reads the same one.
  const review = await research.reviewAccount(domain);
  assert.deepEqual(review.additionalOutreach.map((entry) => [entry.person, entry.message, entry.recordedInThisRun]), [['grace-hopper', kept.message, false]]);
  assert.equal((await outreach.outreachBrief(domain, 'grace-hopper')).recommended.message, kept.message);
});
