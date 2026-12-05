// What a rep posts to the outreach route is a request for a draft or feedback on one, and which it is
// comes from the field the caller used. Seen live: a request for drafts carried a note that itself asked
// for a draft, beside a saved first version. The specialist read the note as a comment on that version,
// kept it as feedback, saved no draft, and the caller could not tell the finished turn from one still
// at work.
//
// These tests hold what the records then promise, whatever a model reads into the words: a direction is
// never kept as feedback, feedback the rep gave still is, and every request says how its turn ended.
// Nothing here reaches a provider or a model: the account is written straight to a temporary store, and
// the turn's end is reported to the library as the route reports it. No test can show that a model words
// its delegation well. The wording it is given is held at the end.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'RESEARCH_MODEL', 'PROSE_API_KEY', 'PROSE_API_URL', 'PROSE_MODEL']) delete process.env[name];
const storeDir = join(mkdtempSync(join(tmpdir(), 'outreach-requests-')), 'accounts');
process.env.ACCOUNT_STORE_DIR = storeDir;

const store = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const outreach = await import('../lib/outreach.ts');
const { outreachRequest, outreachTools } = await import('../lib/outreach-tools.ts');

// ---------------------------------------------------------------- One invented account, as it is saved
const domain = 'requests.example.com';
const at = new Date().toISOString();
const person = (key, name, title) => ({ key, name, firstName: name.split(' ')[0], lastName: name.split(' ').slice(1).join(' '), title, source: 'test', foundBy: [], evidence: { role: [], company: [], identity: [] }, observedAt: at, publishedAt: at, email: { status: 'skipped' }, phone: { status: 'skipped' } });
const move = {
  id: 'move',
  title: 'Platform is moving its consumers off the old queue',
  summary: 'The engineering pages say most consumers are still on the old queue.',
  kind: 'Migration',
  strength: 'strong',
  people: [],
  sources: [{ url: `https://${domain}/engineering/leaving-the-old-queue`, canonical: `${domain}/engineering/leaving-the-old-queue`, publisher: domain, date: at.slice(0, 10), passage: 'Most consumers are still on the old queue, and the rest will take us most of next year.', relation: 'company_engineering', supports: 'The engineering pages say so in their own words.', readAt: at }],
  recordedAt: at,
  confirmedAt: at,
  runId: 'run',
};
// A version as every version is made: Prose writes it from the server's brief, and the review approves
// it. Prose is a stand-in that answers with copy to whoever the brief says it is to. The copy has no
// figure in it and makes no claim about Devin, so nothing but the request bears on what is saved.
const WHAT = 'Devin is the autonomous software engineer that Cognition operates for engineering teams.';
const knowledge = [{ source: 'cognition-messaging', snapshot: '2026-12-08', text: WHAT }];
const copyTo = (name) => ({
  email: `Moving off the old queue\n\n${name}, your engineering pages say most consumers are still on the old queue.\n\nWould it help to compare notes on how other platform teams hand that kind of move to an agent?`,
  linkedin: `${name}, your note on moving consumers off the old queue stood out. Would value connecting.`,
});
const prose = {
  env: { PROSE_API_KEY: 'test-key' },
  http: async (_url, init) => {
    const [told, brief] = JSON.parse(init.body).messages.map((message) => message.content);
    const copy = copyTo(/WHO IT IS TO\n(\p{L}+)/u.exec(brief)[1]);
    return Response.json({ choices: [{ message: { content: /LinkedIn/.test(told) ? copy.linkedin : copy.email } }] });
  },
};
const CHECKED = 'Each statement is the engineering pages’ own, and is attributed to them.';
const save = async ({ person = 'nadia-brandt', nowMs } = {}) => {
  const written = await outreach.writeDraft(domain, { person, capabilities: [WHAT] }, { knowledge, prose, nowMs });
  assert.equal(written.written, true, written.detail);
  const reviewed = await outreach.reviewDraft(domain, person, { findings: ['move'], email: { decision: 'approve', reason: CHECKED }, linkedin: { decision: 'approve', reason: CHECKED } }, nowMs, written.id);
  return { ...written, ...reviewed };
};
const read = (nowMs) => outreach.outreachReadback(domain, nowMs);
// How each request stands, the latest first, as a caller of the route reads it.
const standing = async (nowMs) => (await read(nowMs)).requests.map((request) => [request.id, request.kind, request.status, request.drafts]);

// The note as it was posted live: a request to draft, to polish and to review, and no comment on a draft.
const NOTE = 'Draft a short email and a LinkedIn note about the strongest current finding for the person who owns the work. Try Prose and review that its wording preserves the source evidence.';

test('a direction posted with a request for drafts is never kept as feedback, and a turn that saves nothing says so', async () => {
  await research.admitRun(domain, (kind) => store.newRun(kind, 'agent', 'test model'), 900_000);
  await store.updateAccount(domain, (account) => {
    account.identity = { status: 'resolved', source: 'test', name: 'Marlow Freight', industry: 'Logistics', headcount: 400 };
    account.people = { 'nadia-brandt': person('nadia-brandt', 'Nadia Brandt', 'Director of Platform'), 'omar-reyes': person('omar-reyes', 'Omar Reyes', 'Staff Engineer') };
    account.signals = { status: 'available', runId: account.run.id, startedAt: account.run.startedAt, top: 'move', findings: [structuredClone(move)], tools: [], orgs: [] };
    account.outreach = { person: 'nadia-brandt', message: 'Nadia Brandt runs the platform team. Ask her how the move off the old queue is staffed.', findings: ['move'], at, runId: account.run.id };
  });
  await research.settleRun(domain, 'completed');

  // A first version is already saved, as it was live. Nothing has been posted to the route yet.
  assert.equal((await save()).id, 'nadia-brandt-v1');
  assert.deepEqual([(await read()).requests, (await outreach.outreachBrief(domain)).asked], [[], undefined]);

  // The rep posts { domain, note } with no feedback field. The route records it before the turn starts.
  const asked = await outreach.openRequest(domain, { kind: 'draft', words: '  ' + NOTE.replace('finding for', 'finding  for') + ' ' });
  assert.deepEqual([asked.id, asked.kind, asked.person, asked.words, asked.status, asked.drafts], ['request-1', 'draft', undefined, NOTE, 'open', []]);

  // What the specialist did first, live: record_feedback with the rep's words. It is refused, in any
  // wording, for either scope, and whether or not it names the person whose earlier draft exists.
  await assert.rejects(outreach.recordFeedback(domain, { text: NOTE, scope: 'account' }), /^Error: Not kept\. The rep asked for a draft here and gave no feedback, so nothing in this request is feedback\./);
  await assert.rejects(outreach.recordFeedback(domain, { text: 'Keep emails short, and always try Prose.', scope: 'everywhere', person: 'nadia-brandt' }), /the server hands it to Prose as posted, so keep nothing, and go on to read the brief and have the draft written\.$/);
  // Nothing was written: no note for this account or any other, and no feedback document at all.
  assert.deepEqual([(await read()).feedback, existsSync(join(storeDir, 'outreach', 'feedback.json'))], [[], false]);

  // The brief hands the specialist the rep's words as the server took them, named for what they are.
  const brief = await outreach.outreachBrief(domain);
  assert.deepEqual([brief.ready, brief.feedback, brief.lastDraft.id], [true, [], 'nadia-brandt-v1']);
  assert.deepEqual(brief.asked.map((entry) => [entry.kind, entry.person, entry.words]), [['draft', undefined, NOTE]]);
  assert.match(brief.asked[0].read, /^The rep’s direction for this one draft.* It is not feedback: do not call record_feedback with it\.$/);

  // While the turn is at work the request is open. The version saved before it was asked is not its own.
  assert.deepEqual(await standing(), [['request-1', 'draft', 'open', []]]);

  // The turn ends having saved nothing, which it may: the record does not show who owns the work. The
  // route reports the end with the agent's closing answer, and the caller reads both.
  const why = 'No draft was saved. The record does not show who owns the move off the old queue, so there is nobody to write to as its owner.\n\nA refresh that names the owner would let me draft.';
  const closed = await outreach.closeRequests(domain, ['request-1'], { outcome: 'completed', reply: why + '\n' });
  assert.deepEqual(closed.map((request) => [request.id, request.status, request.drafts, request.reply]), [['request-1', 'no_draft', [], why]]);
  const after = await read();
  assert.deepEqual([after.requests[0].status, after.requests[0].reply, after.requests[0].error, typeof after.requests[0].endedAt], ['no_draft', why, undefined, 'string']);
  // The earlier version is still the latest, and still the copy.
  assert.deepEqual(after.drafts.map((entry) => entry.id), ['nadia-brandt-v1']);
  // An end reported a second time changes nothing.
  assert.deepEqual(await outreach.closeRequests(domain, ['request-1'], { outcome: 'failed', error: 'Reported late.' }), []);
  assert.deepEqual(await standing(), [['request-1', 'draft', 'no_draft', []]]);

  // With no request open, the brief hands none on, and feedback that reaches the agent another way is
  // kept as it always was.
  assert.equal((await outreach.outreachBrief(domain)).asked, undefined);
  assert.deepEqual(await outreach.recordFeedback(domain, { text: 'Sign off with a first name only.', scope: 'account' }), { recorded: true, id: 'note-1', appliesTo: 'this account', about: undefined });
});

test('a request that drafts lists the versions saved for it, and none saved for somebody it did not name', async () => {
  const asked = await outreach.openRequest(domain, { kind: 'draft', person: 'nadia-brandt', words: 'Keep it short.' });
  assert.deepEqual([asked.id, asked.person], ['request-2', 'nadia-brandt']);
  assert.match((await outreach.outreachBrief(domain)).asked[0].read, /^The rep’s direction for this one draft/);

  // The version is listed on the request in the same write that saves it, before the turn has ended.
  assert.equal((await save()).id, 'nadia-brandt-v2');
  assert.equal((await save({ person: 'omar-reyes' })).id, 'omar-reyes-v1');
  assert.deepEqual((await standing())[0], ['request-2', 'draft', 'open', ['nadia-brandt-v2']]);

  const closed = await outreach.closeRequests(domain, ['request-2'], { outcome: 'completed', reply: 'To Nadia Brandt. Subject: Moving off the old queue.' });
  // The closing answer is kept only where it is the reason no draft came. Here the drafts are the answer.
  assert.deepEqual(closed.map((request) => [request.status, request.drafts, request.reply]), [['drafted', ['nadia-brandt-v2'], undefined]]);
  assert.deepEqual(await standing(), [['request-2', 'draft', 'drafted', ['nadia-brandt-v2']], ['request-1', 'draft', 'no_draft', []]]);
  // A version saved after the request closed is not added to it.
  assert.equal((await save()).id, 'nadia-brandt-v3');
  assert.deepEqual((await standing())[0][3], ['nadia-brandt-v2']);

  // A request with nothing added says so, and is no more feedback than one with a note.
  const plain = await outreach.openRequest(domain, { kind: 'draft' });
  assert.deepEqual([plain.id, plain.words], ['request-3', undefined]);
  assert.equal((await outreach.outreachBrief(domain)).asked[0].read, 'The rep asked for a draft and added nothing. No feedback was given: do not call record_feedback.');
  await assert.rejects(outreach.recordFeedback(domain, { text: 'Shorter, and lead with the queue.', scope: 'account' }), /Not kept/);
  await outreach.closeRequests(domain, ['request-3'], { outcome: 'cancelled' });
  assert.deepEqual((await standing())[0], ['request-3', 'draft', 'cancelled', []]);
});

test('feedback the rep posted as feedback is kept and followed, also when it joins a turn that is drafting', async () => {
  const words = 'Shorter, and lead with the queue.';
  const asked = await outreach.openRequest(domain, { kind: 'feedback', words });
  assert.deepEqual([asked.id, asked.kind, asked.words], ['request-4', 'feedback', words]);
  const brief = await outreach.outreachBrief(domain);
  assert.deepEqual(brief.asked.map((entry) => [entry.kind, entry.words, entry.read]), [['feedback', words, 'The rep gave this as feedback on a draft. Keep it with record_feedback in exactly these words, then have the draft written again with `revise`. Nothing else the rep said is feedback.']]);

  const note = await outreach.recordFeedback(domain, { text: words, scope: 'account', person: 'nadia-brandt' });
  assert.deepEqual(note, { recorded: true, id: 'note-2', appliesTo: 'this account', about: 'nadia-brandt-v3' });
  // Every note that applies is in the brief Prose writes from, and the version lists them: nothing is
  // passed on by a model.
  const next = await save();
  assert.deepEqual([next.id, next.feedbackGiven, next.feedback], ['nadia-brandt-v4', [{ id: 'note-1', text: 'Sign off with a first name only.' }, { id: 'note-2', text: words }], ['note-1', 'note-2']]);
  await outreach.closeRequests(domain, ['request-4'], { outcome: 'completed', reply: 'To Nadia Brandt.' });
  assert.deepEqual((await standing())[0], ['request-4', 'feedback', 'drafted', ['nadia-brandt-v4']]);

  // A message sent while a turn runs joins that turn. A request for a draft and feedback posted after it
  // are then answered together, and the one turn's end closes both with the version it saved.
  const first = await outreach.openRequest(domain, { kind: 'draft', words: 'Open on the queue.' });
  const second = await outreach.openRequest(domain, { kind: 'feedback', words: 'No exclamation marks.' });
  assert.deepEqual((await outreach.outreachBrief(domain)).asked.map((entry) => [entry.kind, entry.words]), [['draft', 'Open on the queue.'], ['feedback', 'No exclamation marks.']]);

  // The feedback being open lets nothing else through. The direction posted beside it is refused as it
  // was posted, for either scope and with a person named. So is a model's own account of what the rep
  // wants, and so is the feedback with the direction added to it. Each refusal names what was posted.
  const notPosted = /^Error: Not kept\. Those are not the words the rep posted as feedback\. The feedback in this request is “No exclamation marks\.”\. Keep that, in those words, and nothing else/;
  await assert.rejects(outreach.recordFeedback(domain, { text: 'Open on the queue.', scope: 'account' }), notPosted);
  await assert.rejects(outreach.recordFeedback(domain, { text: 'Open on the queue.', scope: 'everywhere', person: 'nadia-brandt' }), notPosted);
  await assert.rejects(outreach.recordFeedback(domain, { text: 'The rep prefers short emails that open on the queue.', scope: 'account' }), notPosted);
  await assert.rejects(outreach.recordFeedback(domain, { text: 'No exclamation marks. Open on the queue.', scope: 'account' }), notPosted);
  assert.deepEqual((await read()).feedback.map((entry) => entry.text), [words, 'Sign off with a first name only.']);

  // The feedback itself is kept, whatever quotes, case or stops it is passed with, and as the rep posted it.
  assert.deepEqual(await outreach.recordFeedback(domain, { text: '“no exclamation marks”', scope: 'account' }), { recorded: true, id: 'note-3', appliesTo: 'this account', about: undefined });
  assert.equal((await save()).id, 'nadia-brandt-v5');
  const closed = await outreach.closeRequests(domain, [first.id, second.id], { outcome: 'completed' });
  assert.deepEqual(closed.map((request) => [request.id, request.status, request.drafts]), [['request-5', 'drafted', ['nadia-brandt-v5']], ['request-6', 'drafted', ['nadia-brandt-v5']]]);
  // The notes kept are the two the rep gave as feedback and the one given another way. No direction is among them.
  assert.deepEqual((await read()).feedback.map((entry) => entry.text), ['No exclamation marks.', words, 'Sign off with a first name only.']);
});

test('feedback posted on one person’s draft is kept for that person, and a request is handed to the brief of the person it names', async () => {
  const words = 'Drop the second paragraph.';
  const asked = await outreach.openRequest(domain, { kind: 'feedback', person: 'omar-reyes', words });
  assert.deepEqual([asked.id, asked.person], ['request-7', 'omar-reyes']);
  // It is in the brief for the person it names, and not in the brief for anybody else.
  const [recommended, named] = [await outreach.outreachBrief(domain), await outreach.outreachBrief(domain, 'omar-reyes')];
  assert.deepEqual([recommended.contact.key, recommended.asked, named.asked.map((entry) => [entry.kind, entry.person, entry.words])], ['nadia-brandt', undefined, [['feedback', 'omar-reyes', words]]]);

  // The same words, passed as feedback on another person's draft, are not what the rep posted.
  await assert.rejects(outreach.recordFeedback(domain, { text: words, scope: 'account', person: 'nadia-brandt' }), /^Error: Not kept\. The rep gave that feedback on the draft for “omar-reyes”, not for “nadia-brandt”\./);
  assert.equal((await read()).feedback.length, 3);
  // With the person left out, the note is about the draft the rep posted it on.
  assert.deepEqual(await outreach.recordFeedback(domain, { text: words, scope: 'account' }), { recorded: true, id: 'note-4', appliesTo: 'this account', about: 'omar-reyes-v1' });

  // A version saved for somebody else while it is open is not listed as its own.
  assert.equal((await save()).id, 'nadia-brandt-v6');
  assert.deepEqual((await standing())[0], ['request-7', 'feedback', 'open', []]);
  assert.equal((await save({ person: 'omar-reyes' })).id, 'omar-reyes-v2');
  await outreach.closeRequests(domain, ['request-7'], { outcome: 'completed' });
  assert.deepEqual((await standing())[0], ['request-7', 'feedback', 'drafted', ['omar-reyes-v2']]);
});

test('a turn that fails, or never reports its end, leaves no caller waiting and holds no feedback back', async () => {
  const failed = await outreach.openRequest(domain, { kind: 'draft', words: NOTE });
  await outreach.closeRequests(domain, [failed.id], { outcome: 'failed', error: '  The model call  failed. ' });
  let latest = (await read()).requests[0];
  assert.deepEqual([latest.id, latest.status, latest.error, latest.reply], ['request-8', 'failed', 'The model call failed.', undefined]);
  // The route closes a request itself when the session could not be started at all.
  const refused = await outreach.openRequest(domain, { kind: 'feedback', words: 'Shorter.' });
  assert.deepEqual((await outreach.closeRequests(domain, [refused.id], { outcome: 'failed' })).map((request) => request.error), ['The turn failed.']);

  // A turn whose end is never reported. For as long as a drafting turn can take, the request is open.
  const lost = await outreach.openRequest(domain, { kind: 'draft', words: NOTE });
  const soon = Date.now() + outreach.REQUEST_OPEN_MS - 60_000;
  const later = Date.now() + outreach.REQUEST_OPEN_MS + 60_000;
  assert.deepEqual((await standing(soon))[0], [lost.id, 'draft', 'open', []]);
  await assert.rejects(outreach.recordFeedback(domain, { text: 'Use British spelling.', scope: 'account' }, soon), /Not kept/);
  // After that it reads as failed, with why, so a caller stops waiting.
  latest = (await read(later)).requests[0];
  assert.deepEqual([latest.id, latest.status, latest.error], ['request-10', 'failed', 'The turn did not report how it ended. Ask again.']);
  // It no longer stands between the rep and their feedback, is not handed to a later brief, and a
  // version saved later is not counted as its own.
  assert.equal((await outreach.outreachBrief(domain, undefined, later)).asked, undefined);
  assert.equal((await outreach.recordFeedback(domain, { text: 'Use British spelling.', scope: 'account' }, later)).id, 'note-5');
  assert.equal((await save({ nowMs: later })).id, 'nadia-brandt-v7');
  assert.deepEqual((await standing(later))[0][3], []);
  // The record was not rewritten on read, and an end that does arrive late is still recorded.
  assert.equal((await read()).requests[0].status, 'open');
  assert.deepEqual((await outreach.closeRequests(domain, [lost.id], { outcome: 'completed', reply: 'No draft was saved.' })).map((request) => [request.status, request.reply]), [['no_draft', 'No draft was saved.']]);
  // Nothing closes a request it was not asked about, and closing none is no write.
  assert.deepEqual([await outreach.closeRequests(domain, ['request-99'], { outcome: 'completed' }), await outreach.closeRequests(domain, [], { outcome: 'completed' })], [[], []]);
});

test('a request belongs to the session it was sent to, and the account’s session on another release leaves it alone', async () => {
  // After a deploy an account can have a drafting session on each of two releases, and both write to the
  // one record. The older release's session is still answering a request for a draft. This process
  // stands for the newer one.
  const elsewhere = await outreach.openRequest(domain, { kind: 'draft', words: NOTE, release: 'dpl_older' });
  assert.deepEqual([elsewhere.id, elsewhere.release], ['request-11', 'dpl_older']);
  // The caller reads it from the record, wherever it is being answered.
  assert.deepEqual((await standing())[0], ['request-11', 'draft', 'open', []]);

  // This session was not sent it. Its brief does not hand it on, feedback that reaches it another way is
  // kept as before, and a version it saves is not listed on a request it is not answering.
  assert.equal((await outreach.outreachBrief(domain)).asked, undefined);
  assert.equal((await outreach.recordFeedback(domain, { text: 'Plain subject lines.', scope: 'account' })).id, 'note-6');
  assert.equal((await save()).id, 'nadia-brandt-v8');
  assert.deepEqual((await standing())[0], ['request-11', 'draft', 'open', []]);

  // A request of its own is one it answers: the direction is no feedback here either, the version it
  // saves is listed there only, and the end of its turn closes that request by id and no other.
  const mine = await outreach.openRequest(domain, { kind: 'draft', words: 'Keep it short.' });
  assert.deepEqual([mine.id, mine.release], ['request-12', undefined]);
  await assert.rejects(outreach.recordFeedback(domain, { text: 'Keep it short.', scope: 'account' }), /Not kept\. The rep asked for a draft here and gave no feedback/);
  assert.equal((await save()).id, 'nadia-brandt-v9');
  await outreach.closeRequests(domain, [mine.id], { outcome: 'completed' });
  assert.deepEqual((await standing()).slice(0, 2), [['request-12', 'draft', 'drafted', ['nadia-brandt-v9']], ['request-11', 'draft', 'open', []]]);
  // The older session's own turn ends later and closes its own.
  assert.deepEqual((await outreach.closeRequests(domain, [elsewhere.id], { outcome: 'completed', reply: 'No draft was saved.' })).map((request) => [request.id, request.status]), [['request-11', 'no_draft']]);
});

test('a plain request for one person’s draft is claimed in one write: callers at the same moment share one request, and one turn’s end closes it', async () => {
  // Six callers at once. Each read the record, saw nobody asking for Omar's draft, and posted the person
  // and nothing else. One opens the request, and the rest are handed it.
  const claims = await Promise.all(Array.from({ length: 6 }, () => outreach.claimDraftRequest(domain, 'omar-reyes')));
  const opened = claims.filter((claim) => !claim.joined);
  assert.deepEqual([opened.length, [...new Set(claims.map((claim) => claim.request.id))]], [1, ['request-13']]);
  const mine = opened[0].request;
  assert.deepEqual([mine.kind, mine.person, mine.words, mine.status, mine.drafts], ['draft', 'omar-reyes', undefined, 'open', []]);
  // One request is on the record, so one turn is started, and its brief is asked once.
  assert.deepEqual((await standing()).filter((entry) => entry[2] === 'open'), [['request-13', 'draft', 'open', []]]);
  assert.deepEqual((await outreach.outreachBrief(domain, 'omar-reyes')).asked.map((entry) => [entry.kind, entry.person, entry.words, entry.read]), [['draft', 'omar-reyes', undefined, 'The rep asked for a draft and added nothing. No feedback was given: do not call record_feedback.']]);
  // A caller that arrives while the turn is at work joins it as well.
  const late = await outreach.claimDraftRequest(domain, 'omar-reyes');
  assert.deepEqual([late.joined, late.request.id], [true, 'request-13']);

  // Anything else is a request of its own: another person's draft, a draft with a direction, and one
  // that a session on another release is answering.
  const other = await outreach.claimDraftRequest(domain, 'nadia-brandt');
  const directed = await outreach.openRequest(domain, { kind: 'draft', person: 'omar-reyes', words: 'Keep it short.' });
  const elsewhere = await outreach.openRequest(domain, { kind: 'draft', person: 'omar-reyes', release: 'dpl_older' });
  assert.deepEqual([other.joined, other.request.id, directed.id, elsewhere.id], [false, 'request-14', 'request-15', 'request-16']);

  // The one turn saves one version, and its end closes the request it was sent and no other. Everybody
  // who joined reads that end from the same record.
  assert.equal((await save({ person: 'omar-reyes' })).id, 'omar-reyes-v3');
  const closed = await outreach.closeRequests(domain, [mine.id], { outcome: 'completed' });
  assert.deepEqual(closed.map((request) => [request.id, request.status, request.drafts]), [['request-13', 'drafted', ['omar-reyes-v3']]]);
  assert.deepEqual((await standing()).slice(0, 4), [
    ['request-16', 'draft', 'open', []],
    ['request-15', 'draft', 'open', ['omar-reyes-v3']],
    ['request-14', 'draft', 'open', []],
    ['request-13', 'draft', 'drafted', ['omar-reyes-v3']],
  ]);

  // A request that has ended is not joined, and neither is the one with a direction or the other
  // release's, though both are still open for Omar: the next plain post opens its own.
  const next = await outreach.claimDraftRequest(domain, 'omar-reyes');
  assert.deepEqual([next.joined, next.request.id], [false, 'request-17']);
  // Nor is one whose turn never reported its end, so no caller is left waiting on it.
  const later = Date.now() + outreach.REQUEST_OPEN_MS + 60_000;
  const afterLost = await outreach.claimDraftRequest(domain, 'omar-reyes', later);
  assert.deepEqual([afterLost.joined, afterLost.request.id], [false, 'request-18']);

  assert.equal((await outreach.closeRequests(domain, ['request-14', 'request-15', 'request-16', 'request-17', 'request-18'], { outcome: 'cancelled' })).length, 5);
  assert.equal((await read()).requests.some((request) => request.status === 'open'), false);
});

test('on a deployed server, a caller that loses the write to another server joins the request that server opened', async () => {
  const site = 'claimed.example.com';
  const blobs = new Map();
  let version = 0;
  let writes = 0;
  // Another server's write, landing after this server read the record and before its own write.
  let rival;
  store.setBlobClient({
    async read(path) {
      const found = blobs.get(path);
      return found ? { text: found.text, version: found.version } : null;
    },
    async write(path, text, expected) {
      writes++;
      if (rival) {
        const land = rival;
        rival = undefined;
        land(path);
      }
      if ((blobs.get(path)?.version ?? null) !== expected) return false;
      blobs.set(path, { text, version: 'v' + ++version });
      return true;
    },
    async put() {},
    async list(prefix) {
      return [...blobs.keys()].filter((path) => path.startsWith(prefix));
    },
  });
  process.env.ACCOUNT_STORE = 'blob';
  try {
    // Both servers read a record with no request on it. The other one's write lands first.
    rival = (path) => blobs.set(path, { text: JSON.stringify({ domain: site, drafts: [], requests: [{ id: 'request-1', at: new Date().toISOString(), kind: 'draft', person: 'omar-reyes', status: 'open', drafts: [] }] }), version: 'v' + ++version });
    const claims = await Promise.all([outreach.claimDraftRequest(site, 'omar-reyes'), outreach.claimDraftRequest(site, 'omar-reyes')]);
    // This server's write named the version it read and was refused. It read again, found the request
    // the other server opened, and joined it: no second request, and so no second turn.
    assert.deepEqual(claims.map((claim) => [claim.joined, claim.request.id]), [[true, 'request-1'], [true, 'request-1']]);
    const kept = [...blobs.values()].map((blob) => JSON.parse(blob.text).requests.map((request) => [request.id, request.status]));
    assert.deepEqual([kept, writes], [[[['request-1', 'open']]], 3]);

    // Once that request has ended, the next plain post opens its own.
    await outreach.closeRequests(site, ['request-1'], { outcome: 'completed', reply: 'No draft was saved.' });
    const next = await outreach.claimDraftRequest(site, 'omar-reyes');
    assert.deepEqual([next.joined, next.request.id], [false, 'request-2']);
  } finally {
    delete process.env.ACCOUNT_STORE;
    store.setBlobClient(null);
  }
});

test('the route decides which a request is from the field used, and the agents are told the two apart', () => {
  const agentDir = fileURLToPath(new URL('../agent/', import.meta.url));
  const text = (...path) => readFileSync(join(agentDir, ...path), 'utf8');

  // What the account agent is sent. A note is named a direction for this draft and no feedback, and it
  // no longer follows as an unnamed addition. A request with no note says as much. Feedback reads as before.
  const direction = outreachRequest('example.com', { note: NOTE });
  assert.match(direction, /^The rep asks for outreach drafts for the account example\.com: one email and one LinkedIn note\. Do not research\. Draft from what the account already holds\. The rep’s direction for this draft: “Draft a short email .* source evidence\.” It says what this one draft should do\. It is not feedback on a draft, so have nothing kept as feedback\.$/);
  assert.doesNotMatch(direction, /The rep adds|gives feedback/);
  assert.match(outreachRequest('example.com', { person: 'nadia-brandt' }), /to the person with key nadia-brandt: .* The rep gave no feedback, so have nothing kept as feedback\.$/);
  assert.equal(outreachRequest('example.com', { feedback: 'Shorter.' }), 'The rep gives feedback on the outreach drafts for the account example.com: “Shorter.” Have it kept and the drafts revised. Do not research.');

  // The route: the kind comes from the field, the request is recorded before the message is sent, its id
  // goes with the message and back to the caller, and every way the turn can end closes it.
  const channel = text('channels', 'outreach.ts');
  assert.match(channel, /const kind = feedback \? 'feedback' : 'draft';/);
  // Earlier messages the caller pasted are recorded with the request, in the same write as its words, so
  // the server has them before the turn starts and hands them to Prose whatever a model passes on.
  assert.match(channel, /const asked = claim\?\.request \?\? \(await openRequest\(domain, \{ kind, recommendationKey: key, person: person \|\| undefined, words: feedback \|\| note \|\| undefined, correspondence: correspondence \|\| undefined \}\)\);/);
  // Read in the public POST route's own body, so a comment elsewhere in the file is not taken for it.
  // It is the file's only send: a rep's own edit of an email is saved by the server as they wrote it and
  // starts no turn (lib/outreach-edit.ts), so nothing else hands this session a message.
  const posted = channel.indexOf("POST('/eve/v1/outreach', async (request, { from }) => {");
  const route = channel.slice(posted, channel.indexOf('\n  ],\n', posted));
  assert.ok(posted > 0 && route.length > 500 && route.includes('await openRequest(domain') && route.includes('.send(message'), 'the route is read whole');
  assert.deepEqual([route.match(/\.send\(message/g).length, channel.match(/\.send\(/g).length], [1, 1]);
  assert.ok(route.indexOf('await openRequest(domain') < route.indexOf('.send(message'), 'the request is recorded before the turn can start');
  assert.match(channel, /const correspondence = typeof body\?\.correspondence === 'string' \? body\.correspondence\.slice\(0, CORRESPONDENCE_KEPT\)\.trim\(\) : '';/);
  // The message that starts the turn says only that they are there: the words themselves are not in it.
  // A signal the request selects goes with it by the finding's id and version, and nothing else of it.
  assert.match(channel, /outreachRequest\(domain, \{ recommendationVersion: version, person: person \|\| undefined, note: note \|\| undefined, feedback: feedback \|\| undefined, correspondence: Boolean\(correspondence\), \.\.\.\(signal \? \{ finding: signal\.finding\.id, findingVersion: signal\.version \} : \{\}\) \}\)/);
  // A named person with no note, no feedback and no earlier messages is claimed in one write. Whoever
  // joins is answered with the request to wait on before any message is sent, and is handed no session of
  // its own. A request that carries anything of the caller's own is never joined to another's.
  assert.match(channel, /const claim = person && !note && !feedback && !correspondence \? await claimDraftRequest\(domain, person, Date.now\(\), key\) : undefined;/);
  assert.match(channel, /if \(claim\?\.joined\) return json\(\{ ok: true, domain, kind, request: claim\.request\.id, joined: true, read: '\/eve\/v1\/outreach\?domain=' \+ domain \}, 202\);/);
  assert.ok(route.indexOf('await claimDraftRequest(domain') > 0 && route.indexOf('await claimDraftRequest(domain') < route.indexOf('if (claim?.joined) return json(') && route.indexOf('if (claim?.joined) return json(') < route.indexOf('.send(message'), 'a caller that joins starts no turn');
  assert.match(channel, /\.send\(message, \{ auth: null, state: \{ requests: \[asked\.id\] \} \}\)/);
  assert.match(channel, /json\(\{ ok: true, domain, kind, request: asked\.id, sessionId: delivery\.sessionId, read: /);
  assert.match(channel, /async 'turn\.settled'\(event, ctx\)/);
  for (const outcome of ['completed', 'failed', 'cancelled']) assert.match(channel, new RegExp(`await closeRequests\\(domain, asked, \\{ outcome: '${outcome}'`), outcome);
  // A session that could not start is an end too.
  assert.match(channel, /await closeRequests\(domain, \[asked\.id\], \{ outcome: 'failed', error: detail \}\);/);

  // The account agent, the specialist's own description and the specialist are each told the two apart.
  const root = text('instructions.md');
  assert.match(root, /say that they are the rep’s direction for this draft and not feedback/);
  assert.match(root, /\*\*Feedback on a draft\.\*\* Only when the message says the rep gives feedback\./);
  assert.match(root, /A request for drafts is never feedback, whatever its words and whether or not a draft already exists/);
  assert.match(root, /If it saved no draft, say so in your first sentence and give its reason in its words/);
  assert.match(text('subagents', 'outreach', 'agent.ts'), /A request for drafts is not feedback, also when a draft already exists/);
  const guide = text('subagents', 'outreach', 'instructions.md');
  assert.match(guide, /A request to draft is a direction, however it is worded and whether or not an earlier draft exists/);
  assert.match(guide, /Never call `record_feedback` with a direction/);
  assert.match(guide, /When nothing says which it is, treat it as a direction/);
  assert.match(guide, /When the message says the rep gave feedback, or the brief’s `asked` does, call `record_feedback` with their words first/);
  assert.match(guide, /When there is no draft, say so in the first sentence/);
  // The tools say the same where the specialist reads them.
  assert.match(outreachTools.record_feedback.description, /is a direction for that one draft and is never kept here, however it is worded and whether or not an earlier draft exists/);
  assert.match(outreachTools.record_feedback.description, /this is refused while the rep’s request is for a draft and carries no feedback/);
  // And that feedback posted beside a direction lets only the feedback through, in the words posted.
  assert.match(outreachTools.record_feedback.description, /a direction posted beside it, or your own reading of what the rep wants, is refused/);
  assert.match(guide, /When `asked` gives the feedback, pass exactly those words, for the person it names if it names one/);
  assert.match(outreachTools.read_brief.description, /`asked` when the rep’s request came through the outreach route/);
  // Nothing about one account is written into what the agents are told.
  for (const told of [root, guide, text('subagents', 'outreach', 'agent.ts'), outreachTools.record_feedback.description]) assert.doesNotMatch(told, /\bZed\b/);
});
