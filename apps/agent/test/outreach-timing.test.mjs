// A draft is written on some later day than the research, so the brief it is written from says how each
// finding stands on that day. These tests read one saved account on four fixed days and hold what the
// outreach specialist is then told: which findings are current, which have aged at their own pace, which
// is resolved, and whether the saved reason to write now is still handed on. Nothing here reaches a
// provider and no clock is read: the account is written straight to a temporary store, and every read
// names its day.
//
// What is held is what the brief and the write's answer say. They advise and refuse nothing: whether a
// rep still wants a message about work that has aged is the rep's call. No test can show that a model
// heeds it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'RESEARCH_MODEL', 'PROSE_API_KEY', 'PROSE_API_URL', 'PROSE_MODEL']) delete process.env[name];
process.env.ACCOUNT_STORE_DIR = join(mkdtempSync(join(tmpdir(), 'outreach-timing-')), 'accounts');

const store = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const outreach = await import('../lib/outreach.ts');

// ---------------------------------------------------------------- One invented account, as it is saved
const domain = 'timing.example.com';
const at = '2026-11-21T09:00:00.000Z';
const page = (path, date, passage) => ({ url: `https://${domain}/engineering/${path}`, canonical: `${domain}/engineering/${path}`, publisher: domain, date, passage, relation: 'company_engineering', supports: 'The engineering pages say so in their own words.', readAt: at });
const record = (id, kind, over) => ({ id, title: 'A finding about ' + id, summary: 'What the engineering pages say about ' + id + '.', kind, strength: 'moderate', people: [], recordedAt: at, confirmedAt: at, runId: 'run', ...over });
const posted = page('ingest-outage-review', '2026-11-20', 'Six follow-up actions from the ingest outage are still open.');
// Each record is as publish_finding saves it: with the days it was judged worth raising, and the moment
// worked out from them at which it stops standing (`currentUntil`).
const findings = [
  // Two findings whose sources are dated the same day. The research gave the migration 90 days and the
  // follow-up to an outage 14, and named the follow-up as the one to raise first.
  record('move', 'Migration', { strength: 'strong', state: 'open', usefulDays: 90, currentUntil: '2027-02-19T00:00:00.000Z', sources: [page('leaving-the-old-queue', '2026-11-20', 'Most consumers are still on the old queue, and the rest will take us most of next year.')] }),
  record('follow-up', 'Incident', { state: 'open', usefulDays: 14, currentUntil: '2026-12-05T00:00:00.000Z', sources: [posted] }),
  // A record as it was saved before anyone judged how long a finding lasts: none of the three is there.
  record('legacy', 'Workload', { sources: [page('review-queue', '2026-11-20', 'Our review queue is at nine days and we have not found a way to bring it down.')] }),
  // One a later source closed, and one that falls due on a day its old source set.
  record('closed', 'Incident', { state: 'resolved', sources: [page('paging-rota', '2026-12-01', 'Paging has moved to the new rota, and the last action from the outage is closed.')] }),
  record('cutover', 'Deadline', { date: '2027-01-15', currentUntil: '2027-01-16T00:00:00.000Z', sources: [page('roadmap', '2026-05', 'The old queue is switched off on January 15.')] }),
];
// The reason to write now, recorded on the outage review for the 14 days its finding was given.
const reason = 'The outage review lists six follow-up actions as still open.';
const saved = { person: 'nadia-brandt', message: 'Nadia Brandt runs the platform team. Ask her who is carrying the follow-up actions from the ingest outage.', whyNow: reason, whyNowBasis: { finding: 'follow-up', url: posted.url, passage: posted.passage, date: '2026-11-20', days: 14, until: '2026-12-05T00:00:00.000Z' }, findings: ['follow-up', 'move'], at, runId: 'run' };

const [DEC_1, DEC_9, JAN_5, MAR_1] = [Date.UTC(2026, 11, 1, 12), Date.UTC(2026, 11, 9, 12), Date.UTC(2027, 0, 5, 12), Date.UTC(2027, 2, 1, 12)];
const brief = (nowMs) => outreach.outreachBrief(domain, undefined, nowMs);
const standing = (read) => Object.fromEntries(read.findings.map((entry) => [entry.id, entry.timing.stands]));
// The finding marked as the one that leads on the day read. At most one is.
const leading = (read) => read.findings.filter((entry) => entry.strongest).map((entry) => entry.id);
// A version as every version is made: Prose writes it from a brief of the findings named, and it is
// saved with that text as its copy, citing those findings. Prose is a stand-in, and its copy has no
// figure in it and makes no claim about Devin, so nothing but the timing bears on what the write answers.
const WHAT = 'Devin is the autonomous software engineer that Cognition operates for engineering teams.';
const knowledge = [{ source: 'cognition-messaging', snapshot: '2026-12-08', text: WHAT }];
const COPY = {
  email: 'Moving off the old queue\n\nNadia, your engineering pages say most consumers are still on the old queue.\n\nWould it help to compare notes on how other platform teams hand that kind of move to an agent?',
  linkedin: 'Nadia, your note on moving consumers off the old queue stood out. Would value connecting.',
};
const prose = { env: { PROSE_API_KEY: 'test-key' }, http: async (_url, init) => Response.json({ choices: [{ message: { content: /LinkedIn/.test(JSON.parse(init.body).messages[0].content) ? COPY.linkedin : COPY.email } }] }) };
const [SUBJECT, ...PARAGRAPHS] = COPY.email.split('\n\n');
const save = async (cited, nowMs) => {
  const written = await outreach.writeDraft(domain, { person: 'nadia-brandt', capabilities: [WHAT], findings: cited }, { knowledge, prose, nowMs });
  assert.equal(written.written, true, written.detail);
  // However its findings stand that day, the text is the copy as Prose wrote it, and it cites them.
  assert.deepEqual([written.processing, written.findings, written.copy], ['written', cited, { subject: SUBJECT, body: PARAGRAPHS.join('\n\n'), linkedin: COPY.linkedin }]);
  return written;
};

test('a brief says how each finding stands on the day it is read, and each ages at the pace it was given', async () => {
  await research.admitRun(domain, (kind) => store.newRun(kind, 'agent', 'test model'), 900_000);
  await store.updateAccount(domain, (account) => {
    account.identity = { status: 'resolved', source: 'test', name: 'Marlow Freight', industry: 'Logistics', headcount: 400 };
    account.people = { 'nadia-brandt': { key: 'nadia-brandt', name: 'Nadia Brandt', firstName: 'Nadia', lastName: 'Brandt', title: 'Director of Platform', source: 'test', foundBy: [], evidence: { role: [], company: [], identity: [] }, observedAt: at, publishedAt: at, email: { status: 'skipped' }, phone: { status: 'skipped' } } };
    account.signals = { status: 'available', runId: account.run.id, startedAt: account.run.startedAt, top: 'follow-up', findings: structuredClone(findings), tools: [], orgs: [] };
    account.outreach = structuredClone(saved);
  });
  await research.settleRun(domain, 'completed');

  // Ten days after the sources were written, everything open is current, each to its own day. The record
  // nobody judged is read under the short window and says so. The deadline is current until it falls due,
  // though its source is from the spring. The reason to write now is handed on with what it rests on.
  const first = await brief(DEC_1);
  assert.equal(first.ready, true);
  assert.deepEqual(Object.fromEntries(first.findings.map((entry) => [entry.id, entry.timing])), {
    move: { stands: 'current', until: '2027-02-19T00:00:00.000Z', usefulDays: 90 },
    'follow-up': { stands: 'current', until: '2026-12-05T00:00:00.000Z', usefulDays: 14 },
    legacy: { stands: 'current', until: '2026-12-21T00:00:00.000Z', usefulDays: 30, unjudged: true },
    closed: { stands: 'resolved' },
    cutover: { stands: 'due', until: '2027-01-16T00:00:00.000Z' },
  });
  assert.deepEqual([first.recommended.whyNow, first.recommended.whyNowBasis, first.nothingCurrent], [reason, saved.whyNowBasis, undefined]);
  // Nothing withholds a text for how it writes of an aged finding: Prose is told how each stands, and
  // the specialist tells the rep.
  assert.match(first.timingGuide, /Prose is told that an `aged`, `resolved` or `undated` finding is not work going on now, and that at most it asks whether the work still stands\. Where the draft is written from one, say so to the rep\./);
  assert.doesNotMatch(first.timingGuide, /correct or reject/);
  // The finding the research named leads while it stands, and the resolved one is read last.
  assert.deepEqual([first.findings[0].id, leading(first), first.findings.at(-1).id], ['follow-up', ['follow-up'], 'closed']);

  // Eight days on, the outage's follow-up has aged and its reason is withheld. The migration, written
  // about on the same day, is still current. The saved record is as it was.
  const second = await brief(DEC_9);
  assert.deepEqual(standing(second), { move: 'current', 'follow-up': 'aged', legacy: 'current', closed: 'resolved', cutover: 'due' });
  assert.deepEqual([second.recommended.whyNow, second.recommended.whyNowBasis, typeof second.recommended.whyNowWithheld, second.recommended.findings, second.nothingCurrent], [undefined, undefined, 'string', ['follow-up', 'move'], undefined]);
  assert.deepEqual((await store.readAccount(domain)).outreach, saved);
  // And the follow-up no longer leads, though the research named it and nothing has been researched
  // since: the migration, which still stands and is the best supported of what does, leads in its place.
  // The follow-up is still in the brief to read, after everything that stands.
  assert.deepEqual([leading(second), second.findings.map((entry) => entry.id), (await store.readAccount(domain)).signals.top], [['move'], ['move', 'cutover', 'legacy', 'follow-up', 'closed'], 'follow-up']);
  // In January the unjudged record has aged too. In March nothing is current: the migration's 90 days
  // are over and the deadline has passed with no later source, so the brief says to refresh first.
  const third = await brief(JAN_5);
  assert.deepEqual([standing(third), leading(third)], [{ move: 'current', 'follow-up': 'aged', legacy: 'aged', closed: 'resolved', cutover: 'due' }, ['move']]);
  const last = await brief(MAR_1);
  assert.deepEqual(standing(last), { move: 'aged', 'follow-up': 'aged', legacy: 'aged', closed: 'resolved', cutover: 'aged' });
  assert.match(last.nothingCurrent, /Tell the rep the research needs a refresh before outreach/);
  // The record saved before any end was kept is read by its own source's date and the thirty days nobody
  // judged otherwise, like the rest: it stood until 21 December and does not lead in March either. So
  // nothing leads, and every finding is still in the brief to read, by date.
  assert.deepEqual([leading(last), last.findings.map((entry) => entry.id)], [[], ['cutover', 'follow-up', 'legacy', 'move', 'closed']]);
});

test('a draft whose cited findings have all aged or been resolved is written and saved with its copy, and says so for the rep', async () => {
  // While what it cites is current, the answer says nothing about timing.
  const current = await save(['follow-up'], DEC_1);
  assert.deepEqual([current.saved, current.id, current.timingNote], [true, 'nadia-brandt-v1', undefined]);
  // Once it has aged, the draft is still saved, since the rep may have asked knowing that, and the answer
  // names what aged. One current finding among those cited is enough for it to say nothing.
  const aged = await save(['follow-up'], DEC_9);
  assert.equal(aged.saved, true);
  assert.match(aged.timingNote, /No finding this draft cites is current today \(follow-up\).* Tell the rep/);
  assert.equal((await save(['follow-up', 'move'], DEC_9)).timingNote, undefined);
  // Resolved work is not current on any day. A deadline is, until it has passed.
  assert.match((await save(['closed'], DEC_1)).timingNote, /\(closed\)/);
  assert.deepEqual([(await save(['cutover'], JAN_5)).timingNote, typeof (await save(['cutover', 'legacy'], MAR_1)).timingNote], [undefined, 'string']);
});

test('a reason saved while every recent source stood for a quarter keeps the day it was saved to run to', async () => {
  // Such a record has a source date and no days of its own. It is not rewritten or shortened on read: it
  // is shown until the moment saved with it, and the next research run records a current one.
  const earlier = { finding: 'legacy', url: findings[2].sources[0].url, passage: findings[2].sources[0].passage, date: '2026-11-20', until: '2027-02-21T00:00:00.000Z' };
  await store.updateAccount(domain, (account) => void Object.assign(account.outreach, { whyNow: 'The review queue is at nine days.', whyNowBasis: earlier, findings: ['legacy'] }));
  const [january, march] = [await brief(JAN_5), await brief(MAR_1)];
  assert.deepEqual([january.recommended.whyNow, january.recommended.whyNowBasis, standing(january).legacy], ['The review queue is at nine days.', earlier, 'aged']);
  assert.deepEqual([march.recommended.whyNow, typeof march.recommended.whyNowWithheld], [undefined, 'string']);
});
