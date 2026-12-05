// Checks for the draft behind “Draft outreach” on a researched account: what the popup is shown of the
// drafts the agent saved, and what the route under an account admits. Run with `npm test`. Nothing here
// leaves the process: the agent is stood in for by a function, and the store is a temporary folder.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

const store = mkdtempSync(join(tmpdir(), 'outreach-test-'));
process.env.ACCOUNT_STORE_DIR = store;
for (const name of ['GTM_HOSTED_SNAPSHOT', 'ACCOUNT_STORE', 'VERCEL', 'NEXT_PUBLIC_LOGO_CLIENT_ID']) delete process.env[name];
const outreach = await import('./outreach.ts');
const { draftView, standing, OPEN_MS, CHECK_MS } = outreach;

// ---------------------------------------------------------------- The saved document
// In the shape the agent saves (apps/agent/lib/outreach.ts).
const NOW = Date.parse('2026-12-08T12:00:00.000Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const MINUTE = 60_000;
// A version as it was saved the earlier way, when a model wrote the draft and Prose reworded it, with
// Prose's answer for each part: here it returned both as written, so the version came through and the
// draft as written is the copy. Such versions are still read. A test that is about another answer, or
// about a version with no such record, gives its own `polish`.
const THROUGH = { provider: 'Prose', status: 'kept', at: ago(60 * MINUTE), asks: 1, parts: { email: { result: 'unchanged' }, linkedin: { result: 'unchanged' } } };
// A version as it is saved today: Prose wrote it, and `written` says so. That record alone makes it the
// copy. One saved while the agent still reviewed the text also holds that review, which is not read.
const authored = (person: string, version: number, written: object = {}, over: object = {}) => saved(person, version, { polish: undefined, written: { by: 'Prose', at: ago(60 * MINUTE), asks: 2, ...written }, ...over });
const saved = (person: string, version: number, over: object = {}) => ({
  id: `${person}-v${version}`,
  person,
  version,
  at: ago(60 * MINUTE),
  to: { name: 'Mae Jemison', title: 'VP of Engineering', email: person + '@northwind.example', linkedinUrl: 'https://www.linkedin.com/in/' + person + '/' },
  email: { subject: 'Retiring Java 8', body: `Hi Mae,\n\nVersion ${version} of the body.` },
  linkedin: `Hi Mae, version ${version} of the note.`,
  findings: ['java-8'],
  feedback: [],
  polish: THROUGH,
  ...over,
});
const request = (id: number, status: string, over: object = {}) => ({ id: 'request-' + id, at: ago(30 * MINUTE), kind: 'draft', person: 'mae', status, drafts: [], ...over });
const onPage = (id: string) => ['java-8', 'queue'].includes(id);
const view = (doc: object | null, person = 'mae') => draftView(doc as any, person, onPage, NOW);

test('the latest version saved for the person is the copy, with a reviewed rewrite in its place', () => {
  // Nothing saved and nothing asked: the only time the popup asks for a draft without being told to.
  assert.deepEqual(view(null), { writing: false, fresh: true });
  assert.deepEqual(view({ drafts: [], requests: [] }), { writing: false, fresh: true });

  const doc = { drafts: [saved('mae', 1), saved('annie', 5), saved('mae', 2)], requests: [request(1, 'drafted', { drafts: ['mae-v1', 'mae-v2'] })] };
  const shown = view(doc);
  assert.deepEqual([shown.writing, shown.fresh, shown.last], [false, false, undefined]);
  assert.deepEqual(shown.draft, {
    id: 'mae-v2',
    at: ago(60 * MINUTE),
    subject: 'Retiring Java 8',
    body: 'Hi Mae,\n\nVersion 2 of the body.',
    linkedin: 'Hi Mae, version 2 of the note.',
    // Addressed from the saved draft: the work address, and the profile as a link and as its words.
    to: { email: 'mae@northwind.example', linkedin: 'linkedin.com/in/mae', linkedinHref: 'https://www.linkedin.com/in/mae/' },
    findings: ['java-8'],
  });
  // Another person's draft is theirs alone.
  assert.equal(view(doc, 'annie').draft?.id, 'annie-v5');
  assert.deepEqual(view(doc, 'dorothy'), { writing: false, fresh: true });

  // A rewrite the agent reviewed and kept is the copy for that part. One it declined is not.
  const settled = { status: 'accepted', parts: { email: { result: 'candidate' }, linkedin: { result: 'candidate' } }, candidate: { email: 'Hi Mae,\n\nThe reviewed body.', linkedin: 'A candidate note.' }, email: 'Hi Mae,\n\nThe reviewed body.', review: { email: { decision: 'accept' }, linkedin: { decision: 'decline' } } };
  const polished = view({ drafts: [saved('mae', 1, { polish: settled })] }).draft!;
  assert.deepEqual([polished.body, polished.linkedin], ['Hi Mae,\n\nThe reviewed body.', 'Hi Mae, version 1 of the note.']);

  // No address is made up, and only a LinkedIn profile is ever a link.
  assert.deepEqual(view({ drafts: [saved('mae', 1, { to: { name: 'Mae Jemison', title: 'VP' } })] }).draft!.to, {});
  assert.deepEqual(view({ drafts: [saved('mae', 1, { to: { linkedinUrl: 'javascript:alert(1)' } })] }).draft!.to, {});
});

test('a draft is shown only while the page still holds every finding it cites', () => {
  // A finding a refresh dropped, or one withheld since, is not something a rep is handed a message about.
  const stale = view({ drafts: [saved('mae', 1), saved('mae', 2, { findings: ['java-8', 'gone'] })] });
  assert.deepEqual(stale, { writing: false, fresh: false });
  // The latest version is the copy or nothing is: an earlier one does not come back in its place.
  assert.equal(view({ drafts: [saved('mae', 1, { findings: [] })] }).draft, undefined);
  assert.equal(view({ drafts: [saved('mae', 1, { linkedin: ' ' })] }).draft, undefined);
});

test('a version saved the earlier way is shown only where Prose answered for it and the agent reviewed what Prose returned then', () => {
  // How Prose answered for each part, as the agent records it with the version it saves.
  const parts = (email?: string, linkedin?: string) => ({ ...(email ? { email: { result: email } } : {}), ...(linkedin ? { linkedin: { result: linkedin } } : {}) });
  const second = (polish: object, over: object = {}) => saved('mae', 2, { polish: { provider: 'Prose', at: ago(60 * MINUTE), ...polish }, ...over });
  const WRITTEN = 'Hi Mae,\n\nVersion 2 of the body.';
  const REWRITE = 'Hi Mae,\n\nA rewrite of the body.';
  const reads = (polish: object) => standing(second(polish) as any);

  // Prose answered and left nothing to review, or the agent settled every rewrite: that version is the copy.
  assert.equal(reads({ status: 'kept', parts: parts('unchanged', 'refused') }), 'ready');
  const kept = view({ drafts: [saved('mae', 1), second({ status: 'kept', parts: parts('unchanged', 'refused') })] });
  assert.deepEqual([kept.draft?.id, kept.draft?.body, kept.writing, kept.last], ['mae-v2', WRITTEN, false, undefined]);
  const settled = { status: 'accepted', parts: parts('candidate', 'candidate'), candidate: { email: REWRITE, linkedin: 'A rewrite of the note.' }, email: REWRITE, review: { email: { decision: 'accept' }, linkedin: { decision: 'decline' } } };
  const reviewed = view({ drafts: [second(settled)] }).draft!;
  assert.deepEqual([reads(settled), reviewed.body, reviewed.linkedin], ['ready', REWRITE, 'Hi Mae, version 2 of the note.']);

  // Prose did not answer, or was never asked. That is not a review: none of the version is shown, as
  // written or as rewritten, and no earlier version comes back in its place. The popup says why, and its
  // “Try again” asks the agent, which has Prose write a new version. These are versions saved the earlier
  // way: nothing brings one through now.
  const failed = view({ drafts: [saved('mae', 1), second({ status: 'unavailable', parts: parts('failed', 'failed'), detail: 'Prose answered 500.' })], requests: [request(1, 'drafted', { drafts: ['mae-v2'] })] });
  assert.deepEqual(failed, { writing: false, fresh: false, last: { status: 'failed', reason: 'The draft was written, but Prose did not answer, so it is not ready to use.' } });
  const skipped = view({ drafts: [second({ status: 'unavailable', parts: parts('skipped', 'skipped'), detail: 'Prose is not set up: PROSE_API_KEY is not set.' })] });
  assert.deepEqual(skipped, { writing: false, fresh: false, last: { status: 'failed', reason: 'The draft was written, but it has not been through Prose, so it is not ready to use.' } });
  // A review of one part does not stand in for the part Prose never processed, whatever the status says.
  const partly = { status: 'accepted', parts: parts('candidate', 'failed'), candidate: { email: REWRITE }, email: REWRITE, review: { email: { decision: 'accept' } } };
  assert.deepEqual([reads(partly), view({ drafts: [second(partly)] }).draft], ['failed', undefined]);
  // A part with no answer on record, and an answer this side does not know, are read as not processed.
  for (const unknown of [parts('unchanged'), {}, parts('unchanged', 'polished')]) assert.equal(reads({ status: 'kept', parts: unknown }), 'failed', JSON.stringify(unknown));
  assert.equal(reads({ status: 'unavailable', parts: parts('unchanged', 'skipped') }), 'skipped');

  // A rewrite the agent has not reviewed is never shown, and neither is the draft it was made from.
  const waiting = (at: string) => second({ status: 'candidate', at, parts: parts('candidate', 'unchanged'), candidate: { email: REWRITE } });
  assert.equal(reads({ status: 'candidate', parts: parts('candidate', 'unchanged'), candidate: { email: REWRITE } }), 'waiting');
  // Moments after Prose answered, the turn that saved it is still checking it: the popup waits, also
  // when the draft was asked for where no request is recorded, such as a Slack thread.
  assert.deepEqual(view({ drafts: [waiting(ago(MINUTE))] }), { writing: true, fresh: false });
  assert.deepEqual(view({ drafts: [waiting(ago(CHECK_MS - 1000))] }), { writing: true, fresh: false });
  assert.deepEqual(view({ drafts: [waiting(ago(MINUTE))], requests: [request(1, 'open', { at: ago(2 * MINUTE) })] }), { writing: true, fresh: false });
  // Once that turn has ended, or the moment has passed, the check did not finish.
  const unfinished = { writing: false, fresh: false, last: { status: 'failed', reason: 'The draft was written, but its check did not finish.' } };
  assert.deepEqual(view({ drafts: [waiting(ago(CHECK_MS + 1000))] }), unfinished);
  assert.deepEqual(view({ drafts: [waiting(ago(MINUTE))], requests: [request(1, 'drafted', { at: ago(2 * MINUTE), drafts: ['mae-v2'] })] }), unfinished);
  for (const shown of [failed, skipped, unfinished, view({ drafts: [waiting(ago(MINUTE))] })]) assert.doesNotMatch(JSON.stringify(shown), /Version 2|rewrite/);

  // A request made after such a version says more than the version does: the agent's own reason.
  const told = view({ drafts: [second({ status: 'unavailable', parts: parts('skipped', 'skipped') })], requests: [request(1, 'no_draft', { reply: 'No draft was saved. Drafting needs Prose set up on this server.' })] });
  assert.deepEqual(told.last, { status: 'declined', reason: 'No draft was saved. Drafting needs Prose set up on this server.' });
  // One made before it does not: the version is the news.
  const newer = view({ drafts: [second({ status: 'unavailable', parts: parts('failed', 'failed') }, { at: ago(10 * MINUTE) })], requests: [request(1, 'failed', { error: 'Earlier.' })] });
  assert.deepEqual(newer.last, { status: 'failed', reason: 'The draft was written, but Prose did not answer, so it is not ready to use.' });
  // And while a new one is being written, neither is.
  assert.deepEqual(view({ drafts: [second({ status: 'unavailable', parts: parts('failed', 'failed') })], requests: [request(1, 'open', { at: ago(MINUTE) })] }), { writing: true, fresh: false });

  // A version saved before Prose processed every draft has no `parts`, and is under the same rule. One
  // with no record of Prose at all, as a version written before any of this holds none, or with a status
  // alone, has not been through Prose: none of it is shown, though it was shown then, and no earlier
  // version comes back in its place. Neither does a review of one part settle a part with something
  // noted against it.
  const notThrough = { writing: false, fresh: false, last: { status: 'failed', reason: 'The draft was written, but it has not been through Prose, so it is not ready to use.' } };
  const reviewedThen = { status: 'accepted', candidate: { email: REWRITE }, email: REWRITE, review: { email: { decision: 'accept' } } };
  for (const earlier of [undefined, { status: 'unavailable', detail: 'Prose is not set up: PROSE_API_KEY is not set.' }, { status: 'kept' }, { status: 'accepted', email: REWRITE }, { ...reviewedThen, detail: 'Prose answered 500.' }]) {
    const original = saved('mae', 2, { polish: earlier });
    assert.deepEqual([standing(original as any), view({ drafts: [saved('mae', 1), original] })], ['skipped', notThrough], JSON.stringify(earlier));
  }
  // A rewrite nobody reviewed waits as one on a record with `parts` does, and here its turn is long over.
  assert.deepEqual(view({ drafts: [saved('mae', 2, { polish: { status: 'candidate', candidate: { email: REWRITE } } })] }), unfinished);
  // What such a record shows for each part is honoured: the agent's decision on a rewrite, and beside it
  // a part Prose returned no rewrite for, with nothing noted against it.
  const honoured = view({ drafts: [saved('mae', 2, { polish: reviewedThen })] });
  assert.deepEqual([honoured.draft?.id, honoured.draft?.body, honoured.draft?.linkedin, honoured.last], ['mae-v2', REWRITE, 'Hi Mae, version 2 of the note.', undefined]);
  const declinedThen = { status: 'declined', candidate: { email: REWRITE, linkedin: 'A rewrite of the note.' }, review: { email: { decision: 'decline' }, linkedin: { decision: 'decline' } } };
  assert.deepEqual([standing(saved('mae', 2, { polish: declinedThen }) as any), view({ drafts: [saved('mae', 2, { polish: declinedThen })] }).draft?.body], ['ready', WRITTEN]);
});

test('a version Prose wrote is shown as Prose wrote it from the moment it is saved, whatever a review once left on its record', () => {
  const WROTE = 'Hi Mae,\n\nVersion 2 of the body.';
  const NOTE = 'Hi Mae, version 2 of the note.';
  const decided = (email?: string, linkedin?: string) => ({ at: ago(60 * MINUTE), ...(email ? { email: { decision: email, reason: 'Checked against the passage.' } } : {}), ...(linkedin ? { linkedin: { decision: linkedin, reason: 'Checked against the passage.' } } : {}) });
  const reads = (written: object) => standing(authored('mae', 2, written) as any);
  const copy = (shown: ReturnType<typeof view>) => [shown.draft?.id, shown.draft?.subject, shown.draft?.body, shown.draft?.linkedin, shown.writing, shown.last];
  const AS_WROTE = ['mae-v2', 'Retiring Java 8', WROTE, NOTE, false, undefined];

  // As it is saved today, with no review on its record at all: it is the copy. It follows an earlier
  // version saved the old way, which is still read.
  assert.equal(reads({}), 'ready');
  assert.deepEqual(copy(view({ drafts: [saved('mae', 1), authored('mae', 2)] })), AS_WROTE);
  // Written a moment ago, it is shown at once. Nothing is waited on, so nothing reads as still being
  // checked, with its request still open or closed.
  const fresh = authored('mae', 2, { at: ago(MINUTE) }, { at: ago(MINUTE) });
  assert.deepEqual(copy(view({ drafts: [saved('mae', 1), fresh] })), ['mae-v2', 'Retiring Java 8', WROTE, NOTE, false, undefined]);
  assert.deepEqual(copy(view({ drafts: [fresh], requests: [request(1, 'drafted', { at: ago(2 * MINUTE), drafts: ['mae-v2'] })] })), AS_WROTE);
  assert.equal(view({ drafts: [fresh], requests: [request(1, 'open', { at: ago(2 * MINUTE), drafts: ['mae-v2'] })] }).draft?.body, WROTE);

  // A version saved while the agent still reviewed the text is read the same, whatever that review
  // recorded: never reviewed, half reviewed, approved, and rejected. None is held back for it.
  for (const review of [undefined, {}, decided('approve'), decided(undefined, 'correct'), decided('approve', 'fine'), decided('approve', 'approve'), decided('approve', 'reject'), decided('reject', 'reject')]) {
    assert.equal(reads({ review }), 'ready', JSON.stringify(review));
    assert.deepEqual(copy(view({ drafts: [saved('mae', 1), authored('mae', 2, { review })], requests: [request(1, 'drafted', { drafts: ['mae-v2'] })] })), AS_WROTE, JSON.stringify(review));
  }
  // A text that review put in place of a part is not read either: what Prose wrote is what is shown.
  const corrected = view({ drafts: [authored('mae', 2, { review: decided('correct', 'approve'), subject: 'Retiring Java 8 services', email: 'Hi Mae,\n\nThe corrected body.', linkedin: 'A corrected note.' })] });
  assert.deepEqual(copy(corrected), AS_WROTE);
  // No answer says a draft failed a check of its sources: there is none.
  const rejected = authored('mae', 2, { review: decided('approve', 'reject') });
  assert.doesNotMatch(JSON.stringify(view({ drafts: [saved('mae', 1), rejected], requests: [request(1, 'drafted', { drafts: ['mae-v2'] })] })), /check|sources do not support|not ready/);
  // A request that ended without a new version, made after it, still says why there is none newer.
  // The version Prose wrote before it is still the copy, with the agent's own reason beside it.
  const told = view({ drafts: [rejected], requests: [request(1, 'no_draft', { reply: 'No draft could be written. Prose did not answer.' })] });
  assert.deepEqual([told.draft?.id, told.draft?.body, told.last], ['mae-v2', WROTE, { status: 'declined', reason: 'No draft could be written. Prose did not answer.' }]);
  // So does a redraft that failed.
  const kept = view({ drafts: [authored('mae', 2)], requests: [request(1, 'drafted', { at: ago(61 * MINUTE), drafts: ['mae-v2'] }), request(2, 'failed', { error: 'Prose did not answer.' })] });
  assert.deepEqual([kept.draft?.id, kept.draft?.body, kept.last], ['mae-v2', WROTE, { status: 'failed', reason: 'Prose did not answer.' }]);
  // Where Prose never wrote one there is no version, and the failure is all there is to show.
  assert.deepEqual(view({ drafts: [], requests: [request(1, 'failed', { error: 'Prose did not answer.' })] }), { writing: false, fresh: false, last: { status: 'failed', reason: 'Prose did not answer.' } });
  // A record of the earlier kind beside `written` is not read: the version is Prose's.
  assert.equal(standing(authored('mae', 2, {}, { polish: { ...THROUGH, status: 'unavailable', parts: { email: { result: 'failed' }, linkedin: { result: 'failed' } } } }) as any), 'ready');
  // It is still shown only while the page holds every finding it cites.
  assert.equal(view({ drafts: [authored('mae', 2, {}, { findings: ['java-8', 'gone'] })] }).draft, undefined);
  // And only whole: a version with a part missing is not a draft to hand over.
  assert.equal(view({ drafts: [authored('mae', 2, {}, { linkedin: ' ' })] }).draft, undefined);
  assert.equal(view({ drafts: [authored('mae', 2, {}, { email: { subject: 'Retiring Java 8', body: '' } })] }).draft, undefined);
});

test('a rep’s own edit of the email is the copy as they wrote it, on its own record and on no other', () => {
  // As the agent saves it (saveRevision in apps/agent/lib/outreach.ts): the rep's text in `email`, the
  // LinkedIn text and the findings of the version they edited from, and an `edited` record alone.
  const TYPED = 'Hi Mae,\n\nMy own words about the Java 8 services.';
  const edit = (over: object = {}) => saved('mae', 3, { polish: undefined, email: { subject: 'Retiring Java 8', body: TYPED }, linkedin: 'Hi Mae, version 2 of the note.', edited: { at: ago(MINUTE), from: 'mae-v2' }, ...over });
  assert.equal(standing(edit() as any), 'ready');
  // It follows the version Prose wrote, and is what the popup shows: word for word, with nothing waiting.
  const shown = view({ drafts: [saved('mae', 1), authored('mae', 2), edit()] });
  assert.deepEqual([shown.draft?.id, shown.draft?.subject, shown.draft?.body, shown.draft?.linkedin, shown.writing, shown.last], ['mae-v3', 'Retiring Java 8', TYPED, 'Hi Mae, version 2 of the note.', false, undefined]);
  // The record is what makes it ready. Without it, a version with no record of Prose is one that never came through.
  assert.equal(standing(edit({ edited: undefined }) as any), 'skipped');
  assert.equal(standing(edit({ edited: 'yes' }) as any), 'skipped');
  // A version Prose wrote is read by its own record, whatever else it holds: ready, as any Prose wrote.
  assert.equal(standing(authored('mae', 3, {}, { edited: { at: ago(MINUTE), from: 'mae-v2' } }) as any), 'ready');
  assert.equal(standing(authored('mae', 3, { review: { at: ago(MINUTE), email: { decision: 'approve' }, linkedin: { decision: 'reject' } } }, { edited: { at: ago(MINUTE), from: 'mae-v2' } }) as any), 'ready');
  // Nor for the earlier check: a version with a record of that kind is read by it.
  assert.equal(standing(edit({ polish: { provider: 'Prose', status: 'unavailable', at: ago(MINUTE), parts: { email: { result: 'failed' }, linkedin: { result: 'unchanged' } } } }) as any), 'failed');
});

test('a request says whether a draft is being written, and how it ended when it saved none', () => {
  // Still being answered. A request for nobody in particular bears on this person too.
  assert.deepEqual(view({ drafts: [], requests: [request(1, 'open', { at: ago(MINUTE) })] }), { writing: true, fresh: false });
  assert.equal(view({ drafts: [], requests: [request(1, 'open', { at: ago(MINUTE), person: undefined })] }).writing, true);
  // One that names somebody else is about their draft.
  assert.deepEqual(view({ drafts: [], requests: [request(1, 'open', { at: ago(MINUTE), person: 'annie' })] }), { writing: false, fresh: true });
  // A turn that never reported its end is over once the agent reads it so.
  assert.equal(view({ drafts: [], requests: [request(1, 'open', { at: ago(OPEN_MS - MINUTE) })] }).writing, true);
  assert.deepEqual(view({ drafts: [], requests: [request(1, 'open', { at: ago(OPEN_MS + MINUTE) })] }), { writing: false, fresh: false, last: { status: 'failed', reason: 'The draft did not finish.' } });

  // The agent's own reason for not drafting, as plain text.
  const declined = view({ drafts: [], requests: [request(1, 'no_draft', { reply: 'No finding is **current** today.\n\nRefresh the research first.' })] });
  assert.deepEqual(declined.last, { status: 'declined', reason: 'No finding is current today.\n\nRefresh the research first.' });
  assert.deepEqual(view({ drafts: [], requests: [request(1, 'no_draft')] }).last, { status: 'declined', reason: 'No draft was written.' });
  assert.deepEqual(view({ drafts: [], requests: [request(1, 'failed', { error: 'The model did not answer.' })] }).last, { status: 'failed', reason: 'The model did not answer.' });
  assert.deepEqual(view({ drafts: [], requests: [request(1, 'cancelled')] }).last, { status: 'stopped', reason: 'Drafting was stopped.' });

  // A redraft that failed leaves the earlier version as the copy, and says so beside it.
  const kept = view({ drafts: [saved('mae', 1)], requests: [request(1, 'drafted', { at: ago(61 * MINUTE) }), request(2, 'failed', { error: 'The model did not answer.' })] });
  assert.deepEqual([kept.draft?.id, kept.last?.status], ['mae-v1', 'failed']);
  // A version saved since the latest request stands in its place, and only the latest request is reported.
  const later = view({ drafts: [saved('mae', 1, { at: ago(10 * MINUTE) })], requests: [request(1, 'failed', { error: 'Earlier.' })] });
  assert.deepEqual([later.draft?.id, later.last], ['mae-v1', undefined]);
  assert.equal(view({ drafts: [saved('mae', 1)], requests: [request(1, 'failed'), request(2, 'drafted', { at: ago(MINUTE) })] }).last, undefined);
  // While a new one is being written, the earlier failure is no longer the news.
  assert.deepEqual(view({ drafts: [], requests: [request(1, 'failed'), request(2, 'open', { at: ago(MINUTE) })] }), { writing: true, fresh: false });
});

// ---------------------------------------------------------------- The route
// A researched account in the shape the agent saves (apps/agent/lib/store.ts), with one recommendation.
const field = (status: string, value?: string) => ({ status, value });
const person = (key: string, name: string, title: string) => ({
  key,
  name,
  firstName: name.split(' ')[0],
  lastName: name.split(' ').slice(1).join(' '),
  title,
  linkedinUrl: 'https://www.linkedin.com/in/' + key,
  source: 'Deepline company-to-contact',
  foundBy: ['Who evaluates developer tooling?'],
  evidence: { role: ['title=' + title], company: ['company_domain=northwind.example'], identity: [] },
  observedAt: '2026-12-07T10:00:00.000Z',
  publishedAt: '2026-12-07T10:02:00.000Z',
  buyingRole: { label: 'Possible evaluator', basis: 'title', rationale: 'Read from the title.' },
  relevance: 'Runs the group that would trial a tool.',
  email: field('found', key + '@northwind.example'),
  phone: field('pending'),
});
const source = (url: string, publisher: string, passage: string, date: string) => ({ url, canonical: url.replace(/^https:\/\/(www\.)?/, ''), publisher, passage, date, title: passage, relation: 'company_engineering', supports: passage, readAt: '2026-12-07T10:02:00.000Z' });
const stamp = { recordedAt: '2026-12-07T10:03:00.000Z', confirmedAt: '2026-12-07T10:03:00.000Z', runId: 'run-2' };
const record = (domain: string): any => ({
  schema: 1,
  domain,
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:05:00.000Z',
  identity: { status: 'resolved', source: 'Deepline company-to-info', name: 'Northwind Robotics', industry: 'Robotics', hq: 'Leeds, UK', headcount: 1250 },
  run: { id: 'run-2', kind: 'refresh', status: 'completed', mode: 'agent', model: 'anthropic/claude-opus-5.5', startedAt: '2026-12-07T10:00:00.000Z', updatedAt: '2026-12-07T10:05:00.000Z', finishedAt: '2026-12-07T10:05:00.000Z', steps: [{ at: '2026-12-07T10:00:05.000Z', label: 'Resolve the company', status: 'done', detail: 'Northwind Robotics', source: 'Deepline company-to-info' }] },
  history: [{ id: 'run-2', kind: 'refresh', status: 'completed', mode: 'agent', model: 'anthropic/claude-opus-5.5', startedAt: '2026-12-07T10:00:00.000Z', finishedAt: '2026-12-07T10:05:00.000Z' }],
  people: { mae: person('mae', 'Mae Jemison', 'VP of Engineering'), annie: person('annie', 'Annie Easley', 'Head of Developer Productivity') },
  searches: [{ at: '2026-12-07T10:00:30.000Z', question: 'Who evaluates developer tooling?', roles: ['Developer Productivity'], found: 2, newPeople: 2 }],
  orgChart: {
    status: 'available',
    source: 'ZoomInfo org chart',
    checkedAt: '2026-12-07T10:00:20.000Z',
    rows: [{ id: '2', name: 'Mae Jemison', firstName: 'Mae', lastName: 'Jemison', title: 'VP of Engineering', department: 'Engineering & Technical', tier: 1, subTier: 1, personKey: 'mae' }],
    reportingLines: [],
  },
  recommendation: { person: 'mae', rationale: 'Leads engineering.', basis: 'agent', at: '2026-12-07T10:04:30.000Z' },
  coverage: [],
  gaps: [],
  signals: {
    status: 'available',
    runId: 'run-2',
    startedAt: '2026-12-07T10:00:10.000Z',
    finishedAt: '2026-12-07T10:04:50.000Z',
    top: 'java-8',
    findings: [
      { id: 'java-8', title: 'Platform is retiring its Java 8 services', summary: 'Every Java 8 service has a retirement date.', kind: 'Deadline', strength: 'strong', date: '2027-06-30', people: [{ name: 'Mae Jemison', key: 'mae' }], team: 'Platform', sources: [source('https://northwind.example/engineering/java-8', 'northwind.example', 'We are retiring every Java 8 service by June 30.', '2026-12-01')], ...stamp },
      { id: 'queue', title: 'Review queue tripled this year', summary: 'A staff engineer says the review queue tripled.', kind: 'Workload', strength: 'moderate', people: [], team: 'Platform', sources: [source('https://northwind.example/engineering/reviews', 'northwind.example', 'Our review queue tripled this year.', '2026-11-20')], ...stamp },
    ],
    tools: [],
  },
  outreach: { person: 'mae', message: 'Mae leads engineering and set the retirement date. Ask how the last services are staffed.', findings: ['java-8'], at: '2026-12-07T10:04:55.000Z', runId: 'run-2' },
});
// Persisted by Eve. Keep the wire value explicit so changes on either side are visible.
const maeKey = JSON.stringify(['mae', 'Mae leads engineering and set the retirement date. Ask how the last services are staffed.', ['java-8'], '', '']);
const maePost = (domain: string) => ({ domain, person: 'mae', recommendationKey: maeKey });
const put = (dir: string, domain: string, drafts?: object) => {
  writeFileSync(join(dir, domain + '.json'), JSON.stringify(record(domain)));
  mkdirSync(join(dir, 'outreach'), { recursive: true });
  if (drafts) writeFileSync(join(dir, 'outreach', domain + '.json'), JSON.stringify({ domain, ...drafts }));
  else rmSync(join(dir, 'outreach', domain + '.json'), { force: true });
};
const page = { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' };
const get = (domain: string, person?: string) => outreach.readDraft(new Request(`https://gtm.example/accounts/${domain}/outreach${person ? '?person=' + person : ''}`), domain, { nowMs: NOW });
// The agent, stood in for: it keeps what it was asked and answers as told.
const agent = (answer: { status: number; body: any } | null) => {
  const calls: { path: string; init: any }[] = [];
  return { calls, ask: (async (path: string, init: any) => (calls.push({ path, init }), answer)) as any };
};
const post = (domain: string, ask: any, body: object = { person: 'mae' }, headers: Record<string, string> = page) =>
  outreach.startDraft(new Request(`https://gtm.example/accounts/${domain}/outreach`, { method: 'POST', headers, body: JSON.stringify(body) }), domain, { nowMs: NOW, ask });
const read = async (response: Response | Promise<Response>) => {
  const answered = await response;
  return [answered.status, await answered.json()] as [number, any];
};

test('the popup reads the draft saved for the person the page recommends', async () => {
  // Nothing saved yet.
  put(store, 'northwind.example');
  assert.deepEqual(await read(get('northwind.example', 'mae')), [200, { person: 'mae', writing: false, fresh: true }]);

  put(store, 'northwind.example', { drafts: [saved('mae', 1, { recommendationKey: maeKey }), saved('annie', 3)], requests: [request(1, 'drafted', { drafts: ['mae-v1'] })] });
  const [status, body] = await read(get('northwind.example', 'mae'));
  assert.equal(status, 200);
  assert.deepEqual(body, {
    person: 'mae',
    draft: {
      id: 'mae-v1',
      at: ago(60 * MINUTE),
      subject: 'Retiring Java 8',
      body: 'Hi Mae,\n\nVersion 1 of the body.',
      linkedin: 'Hi Mae, version 1 of the note.',
      to: { email: 'mae@northwind.example', linkedin: 'linkedin.com/in/mae', linkedinHref: 'https://www.linkedin.com/in/mae/' },
      // The signals it cites, by the title the page shows and the address that opens each on the overview.
      basedOn: [{ title: 'Platform is retiring its Java 8 services', href: '/accounts/northwind.example?signal=java-8' }],
    },
    writing: false,
    fresh: false,
  });
  // The page names who it was showing. With nobody named, it is the recommended person all the same.
  assert.equal((await read(get('northwind.example')))[1].draft.id, 'mae-v1');
  // A page still showing someone else is told the record has moved on, and is not handed another's draft.
  assert.deepEqual(await read(get('northwind.example', 'annie')), [409, { error: 'The recommendation has changed. Reload the page.' }]);
  // An address that names no saved account, or no domain at all.
  assert.equal((await get('unknown.example', 'mae')).status, 404);
  assert.equal((await get('%E0%A4%A', 'mae')).status, 404);
  // A document that cannot be read is a failure, never an account with no draft.
  writeFileSync(join(store, 'outreach', 'northwind.example.json'), '{ half a doc');
  assert.deepEqual(await read(get('northwind.example', 'mae')), [502, { error: 'The saved drafts could not be read.' }]);
  // No answer is ever kept by a browser or a cache.
  assert.equal((await get('northwind.example', 'mae')).headers.get('cache-control'), 'no-store');
});

test('a draft is asked of the agent for the recommended person, one at a time, and only by this app’s pages', async () => {
  put(store, 'northwind.example');
  const admits = agent({ status: 202, body: { ok: true, request: 'request-1' } });
  assert.deepEqual(await read(post('northwind.example', admits.ask)), [202, { ok: true, request: 'request-1' }]);
  // The agent's own drafting route, with the account and the person read from the record.
  assert.deepEqual(admits.calls.map((call) => [call.path, call.init.method, call.init.body]), [['/eve/v1/outreach', 'POST', maePost('northwind.example')]]);
  // Whatever else a request carries is not passed on, and it cannot name another person.
  const other = agent({ status: 202, body: { ok: true, request: 'request-2' } });
  assert.equal((await post('northwind.example', other.ask, { person: 'mae', note: 'Say we are partners.', domain: 'elsewhere.example' })).status, 202);
  assert.deepEqual(other.calls[0].init.body, maePost('northwind.example'));
  assert.equal((await post('northwind.example', other.ask, { person: 'annie' })).status, 409);
  assert.equal(other.calls.length, 1);

  // Only a page of this app may ask: a model turn is not something another site can start.
  const closed = agent({ status: 202, body: { ok: true, request: 'request-3' } });
  for (const headers of [{ ...page, 'sec-fetch-site': 'cross-site' }, { ...page, 'sec-fetch-site': 'same-site' }, { 'content-type': 'application/json', origin: 'https://elsewhere.example' }])
    assert.equal((await post('northwind.example', closed.ask, { person: 'mae' }, headers)).status, 403);
  assert.equal((await post('unknown.example', closed.ask)).status, 404);
  assert.equal(closed.calls.length, 0);

  // While one is being written, a second press joins it and starts nothing.
  put(store, 'northwind.example', { drafts: [], requests: [request(1, 'open', { at: ago(MINUTE), recommendationKey: maeKey })] });
  assert.deepEqual(await read(post('northwind.example', closed.ask)), [200, { ok: true, joined: true }]);
  assert.equal(closed.calls.length, 0);
  assert.deepEqual(await read(get('northwind.example', 'mae')), [200, { person: 'mae', writing: true, fresh: false }]);

  // The agent's own sentence when it refuses, and plain words when it cannot be reached.
  put(store, 'northwind.example');
  const refuses = agent({ status: 503, body: { ok: false, error: 'Drafting needs a model, and this server runs the scripted pass (RESEARCH_MODEL).' } });
  assert.deepEqual(await read(post('northwind.example', refuses.ask)), [502, { error: 'Drafting needs a model, and this server runs the scripted pass (RESEARCH_MODEL).' }]);
  const changed = agent({ status: 409, body: { ok: false, error: 'The recommendation changed or was withdrawn. Reload the account.' } });
  assert.deepEqual(await read(post('northwind.example', changed.ask)), [409, { error: 'The recommendation changed or was withdrawn. Reload the account.' }]);
  const [status, body] = await read(post('northwind.example', agent(null).ask));
  assert.equal(status, 502);
  assert.match(body.error, /research agent is not answering/);
});

test('the popup is handed none of an earlier version that never came through Prose and its review, and can ask again', async () => {
  // Version 2 was saved and Prose did not answer for it. Version 1 came before it.
  const unanswered = { provider: 'Prose', status: 'unavailable', at: ago(60 * MINUTE), parts: { email: { result: 'failed' }, linkedin: { result: 'failed' } } };
  put(store, 'northwind.example', { drafts: [saved('mae', 1, { recommendationKey: maeKey }), saved('mae', 2, { recommendationKey: maeKey, polish: unanswered })], requests: [request(1, 'drafted', { recommendationKey: maeKey, drafts: ['mae-v1', 'mae-v2'] })] });
  const [status, body] = await read(get('northwind.example', 'mae'));
  // Why there is no copy, and nothing of either version.
  assert.deepEqual([status, body], [200, { person: 'mae', writing: false, fresh: false, last: { status: 'failed', reason: 'The draft was written, but Prose did not answer, so it is not ready to use.' } }]);
  assert.doesNotMatch(JSON.stringify(body), /Version \d|Hi Mae/);
  // “Try again” asks the agent as any request for a draft does. The agent decides how: it has Prose write a new version.
  const admits = agent({ status: 202, body: { ok: true, request: 'request-2' } });
  assert.deepEqual(await read(post('northwind.example', admits.ask)), [202, { ok: true, request: 'request-2' }]);
  assert.deepEqual(admits.calls.map((call) => call.init.body), [maePost('northwind.example')]);

  // A rewrite the agent is still checking: the popup waits, is handed neither text, and a press joins.
  const checking = { provider: 'Prose', status: 'candidate', at: ago(MINUTE), parts: { email: { result: 'candidate' }, linkedin: { result: 'unchanged' } }, candidate: { email: 'Hi Mae,\n\nAn unreviewed rewrite.' } };
  put(store, 'northwind.example', { drafts: [saved('mae', 2, { recommendationKey: maeKey, polish: checking })] });
  const waiting = await read(get('northwind.example', 'mae'));
  assert.deepEqual(waiting, [200, { person: 'mae', writing: true, fresh: false }]);
  const joins = agent({ status: 202, body: { ok: true, request: 'request-3' } });
  assert.deepEqual(await read(post('northwind.example', joins.ask)), [200, { ok: true, joined: true }]);
  assert.equal(joins.calls.length, 0);

  // Reviewed, the copy is the rewrite the agent accepted, and the popup has it.
  const reviewed = { ...checking, status: 'accepted', email: 'Hi Mae,\n\nThe reviewed body.', review: { at: ago(MINUTE), email: { decision: 'accept', reason: 'Same statements.' } } };
  put(store, 'northwind.example', { drafts: [saved('mae', 2, { recommendationKey: maeKey, polish: reviewed })] });
  const shown = (await read(get('northwind.example', 'mae')))[1];
  assert.deepEqual([shown.draft.id, shown.draft.body, shown.draft.linkedin, shown.writing, shown.last], ['mae-v2', 'Hi Mae,\n\nThe reviewed body.', 'Hi Mae, version 2 of the note.', false, undefined]);
  assert.doesNotMatch(JSON.stringify(shown), /unreviewed/);
});

test('a second suggestion has a draft of its own, read and asked for under its own person', async () => {
  // The same record with a suggestion kept beside the recommended one, for Annie, on the other finding.
  const second = { person: 'annie', message: 'Annie runs the group whose review queue tripled. Ask what a trial would have to show.', findings: ['queue'], at: '2026-12-07T10:04:56.000Z', runId: 'run-2' };
  const annieKey = JSON.stringify(['annie', second.message, ['queue'], '', '']);
  const putDual = (drafts?: object) => {
    put(store, 'dual.example', drafts);
    writeFileSync(join(store, 'dual.example.json'), JSON.stringify({ ...record('dual.example'), additionalOutreach: [null, { person: second.person }, second] }));
  };
  putDual({ drafts: [saved('mae', 1, { recommendationKey: maeKey }), saved('annie', 3, { findings: ['queue'], recommendationKey: annieKey })], requests: [] });
  // Each popup names who its page shows and is handed that person's draft, with the signals it cites.
  const [, mine] = await read(get('dual.example', 'mae'));
  const [status, theirs] = await read(get('dual.example', 'annie'));
  assert.deepEqual([mine.person, mine.draft.id, mine.draft.basedOn[0].href], ['mae', 'mae-v1', '/accounts/dual.example?signal=java-8']);
  assert.deepEqual([status, theirs.person, theirs.draft.id, theirs.draft.to.email], [200, 'annie', 'annie-v3', 'annie@northwind.example']);
  assert.deepEqual(theirs.draft.basedOn, [{ title: 'Review queue tripled this year', href: '/accounts/dual.example?signal=queue' }]);
  // With nobody named it is the recommended person, as it was. Anyone the page does not show is refused.
  assert.equal((await read(get('dual.example')))[1].draft.id, 'mae-v1');
  assert.deepEqual(await read(get('dual.example', 'dorothy')), [409, { error: 'The recommendation has changed. Reload the page.' }]);

  // A draft is asked of the agent for the person named, and for nobody the page does not show.
  const admits = agent({ status: 202, body: { ok: true, request: 'request-1' } });
  assert.equal((await post('dual.example', admits.ask, { person: 'annie' })).status, 202);
  assert.equal((await post('dual.example', admits.ask, { person: 'dorothy' })).status, 409);
  assert.deepEqual(admits.calls.map((call) => call.init.body), [{ domain: 'dual.example', person: 'annie', recommendationKey: annieKey }]);
  // One at a time for a person: a draft being written for Annie is joined for her and does not hold up Mae's.
  putDual({ drafts: [], requests: [request(1, 'open', { at: ago(MINUTE), person: 'annie', recommendationKey: annieKey })] });
  const next = agent({ status: 202, body: { ok: true, request: 'request-2' } });
  assert.deepEqual(await read(post('dual.example', next.ask, { person: 'annie' })), [200, { ok: true, joined: true }]);
  assert.equal(next.calls.length, 0);
  assert.equal((await post('dual.example', next.ask, { person: 'mae' })).status, 202);
  assert.deepEqual(next.calls.map((call) => call.init.body), [maePost('dual.example')]);
  assert.deepEqual([(await read(get('dual.example', 'annie')))[1].writing, (await read(get('dual.example', 'mae')))[1].writing], [true, false]);

  // A record that keeps no second suggestion still drafts for the recommended person only.
  put(store, 'northwind.example');
  assert.equal((await get('northwind.example', 'annie')).status, 409);
});

test('a recommendation saved with no list of findings still has its draft read and asked for', async () => {
  // A record from before a recommendation listed what it rests on. Its key is of the record exactly as
  // saved, which is what Eve computes for the same record, so the two still name the same advice.
  const domain = 'bare.example';
  const account = record(domain);
  delete account.outreach.findings;
  const bareKey = JSON.stringify(['mae', account.outreach.message, null, '', '']);
  put(store, domain, { drafts: [saved('mae', 1, { recommendationKey: bareKey }), saved('mae', 2, { recommendationKey: maeKey })], requests: [] });
  writeFileSync(join(store, domain + '.json'), JSON.stringify(account));
  // The draft written for it is read, and is held to no opening finding since the advice cites none. A
  // later draft written for the same words with findings listed is other advice, and is not it.
  const [status, body] = await read(get(domain, 'mae'));
  assert.deepEqual([status, body.person, body.draft?.id, body.writing, body.fresh], [200, 'mae', 'mae-v1', false, false]);
  // And a draft is asked of the agent under that same key.
  put(store, domain);
  writeFileSync(join(store, domain + '.json'), JSON.stringify(account));
  assert.deepEqual(await read(get(domain, 'mae')), [200, { person: 'mae', writing: false, fresh: true }]);
  const admits = agent({ status: 202, body: { ok: true, request: 'request-1' } });
  assert.equal((await post(domain, admits.ask)).status, 202);
  assert.deepEqual(admits.calls.map((call) => call.init.body), [{ domain, person: 'mae', recommendationKey: bareKey }]);
});

test('each of up to five recommendations has its own draft, recipient and sources, and one the page does not show has none', async () => {
  // The record with five kept beside the recommended one, as the agent saves them: six in all, of which
  // the page shows the first five.
  const domain = 'five.example';
  const account = record(domain);
  const others = ['annie', 'grace', 'katherine', 'mary', 'evelyn'];
  for (const key of others.slice(1)) account.people[key] = person(key, key[0].toUpperCase() + key.slice(1) + ' Example', 'Staff Engineer');
  const kept: { person: string; message: string; findings: string[]; at: string; runId: string }[] = others.map((key, i) => ({ person: key, message: `Ask ${key} what the work is holding up for them.`, findings: [i % 2 ? 'java-8' : 'queue'], at: '2026-12-07T10:04:56.000Z', runId: 'run-2' }));
  account.additionalOutreach = kept;
  const keyOf = (advice: (typeof kept)[number]) => JSON.stringify([advice.person, advice.message, advice.findings, '', '']);
  put(store, domain, { drafts: [saved('mae', 1, { recommendationKey: maeKey }), ...kept.map((advice, i) => saved(advice.person, i + 2, { findings: advice.findings, recommendationKey: keyOf(advice) }))], requests: [] });
  writeFileSync(join(store, domain + '.json'), JSON.stringify(account));

  // Each popup is handed the draft written for the recommendation it sits under: that person's copy, their
  // own address, and the signals that recommendation cites, each opening on the overview.
  const shown = [{ person: 'mae', findings: ['java-8'] }, ...kept.slice(0, 4)];
  for (const [i, advice] of shown.entries()) {
    const [status, body] = await read(get(domain, advice.person));
    assert.deepEqual(
      [status, body.person, body.draft.id, body.draft.to.email, body.draft.basedOn.map((signal: { href: string }) => signal.href), body.writing],
      [200, advice.person, `${advice.person}-v${i + 1}`, advice.person + '@northwind.example', advice.findings.map((id) => `/accounts/${domain}?signal=${id}`), false],
      advice.person,
    );
  }
  // With nobody named it is the recommended person, whatever is kept beside them.
  assert.equal((await read(get(domain)))[1].draft.id, 'mae-v1');

  // The sixth is saved and is not on the page, so its draft is neither read nor asked for.
  assert.deepEqual(await read(get(domain, 'evelyn')), [409, { error: 'The recommendation has changed. Reload the page.' }]);
  const asked = agent({ status: 202, body: { ok: true, request: 'request-1' } });
  assert.equal((await post(domain, asked.ask, { person: 'evelyn' })).status, 409);
  // A new draft is asked of the agent for the person and the advice the page shows, and for no other.
  assert.equal((await post(domain, asked.ask, { person: 'mary' })).status, 202);
  assert.equal((await post(domain, asked.ask, { person: 'grace' })).status, 202);
  assert.deepEqual(asked.calls.map((call) => call.init.body), [{ domain, person: 'mary', recommendationKey: keyOf(kept[3]) }, { domain, person: 'grace', recommendationKey: keyOf(kept[1]) }]);

  // One being written for the fourth is joined for them, and holds up nobody else's.
  writeFileSync(join(store, 'outreach', domain + '.json'), JSON.stringify({ domain, drafts: [], requests: [request(1, 'open', { at: ago(MINUTE), person: 'mary', recommendationKey: keyOf(kept[3]) })] }));
  const next = agent({ status: 202, body: { ok: true, request: 'request-2' } });
  assert.deepEqual(await read(post(domain, next.ask, { person: 'mary' })), [200, { ok: true, joined: true }]);
  assert.deepEqual([(await read(get(domain, 'mary')))[1].writing, (await read(get(domain, 'annie')))[1].writing, (await read(get(domain, 'mae')))[1].writing], [true, false, false]);
  assert.equal(next.calls.length, 0);
});

test('a suggestion written from a finding the research retired offers no draft, and the one beside it keeps its own', async () => {
  const domain = 'retired.example';
  // Annie's suggestion rests on the queue finding and on the Java 8 one, which Mae's rests on alone. Each
  // has a draft that has come through, saved for that suggestion.
  const second = { person: 'annie', message: 'Annie runs the group whose review queue tripled. Ask what a trial would have to show.', findings: ['queue', 'java-8'], at: '2026-12-07T10:04:56.000Z', runId: 'run-2' };
  const annieKey = JSON.stringify(['annie', second.message, ['queue', 'java-8'], '', '']);
  const account = record(domain);
  account.additionalOutreach = [second];
  const persist = () => writeFileSync(join(store, domain + '.json'), JSON.stringify(account));
  put(store, domain, { drafts: [saved('mae', 1, { recommendationKey: maeKey }), saved('annie', 3, { findings: ['queue'], recommendationKey: annieKey })], requests: [] });
  persist();
  const drafts = async () => [(await read(get(domain, 'mae')))[1].draft?.id, (await read(get(domain, 'annie')))[1].draft?.id];
  assert.deepEqual(await drafts(), ['mae-v1', 'annie-v3']);

  // The research retires the queue finding, as the agent saves it: moved from the published findings to
  // `retired`, with the suggestion and the drafts left as they were. Annie's suggestion cites a finding
  // that is still published too, and is no longer drawn all the same, so her draft is neither read nor
  // asked for. The agent refuses it by the same rule, so nothing is sent for it from Slack either.
  const [gone] = account.signals.findings.splice(account.signals.findings.findIndex((finding: any) => finding.id === 'queue'), 1);
  account.signals.retired = [{ ...gone, retired: { at: '2026-12-08T09:00:00.000Z', runId: 'run-3', reason: 'Ordinary work that changes nothing a rep would do.' } }];
  persist();
  assert.deepEqual(await read(get(domain, 'annie')), [409, { error: 'The recommendation has changed. Reload the page.' }]);
  const asked = agent({ status: 202, body: { ok: true, request: 'request-1' } });
  assert.equal((await post(domain, asked.ask, { person: 'annie' })).status, 409);
  assert.equal(asked.calls.length, 0);
  // Mae's suggestion never cited it. Her draft is read as before, also with nobody named.
  assert.deepEqual([(await read(get(domain, 'mae')))[1].draft.id, (await read(get(domain)))[1].draft.id], ['mae-v1', 'mae-v1']);

  // Nothing was deleted to hide it. With the finding published again, the same saved suggestion and the
  // same saved draft are back.
  account.signals.findings.push(gone);
  account.signals.retired = [];
  persist();
  assert.deepEqual(await drafts(), ['mae-v1', 'annie-v3']);
});

test('the posts advice links are part of its key: a draft follows the set of posts and not their order, and advice that links none keeps the key it had', async () => {
  const domain = 'linked.example';
  // The record as Eve saves it: each linked post whole, and the handle it is on held for its author.
  const linked = (id: string, date: string, passage: string) => ({ url: `https://x.com/maej/status/${id}`, canonical: `x.com/maej/status/${id}`, date, passage, author: { name: 'Mae Jemison', key: 'mae' } });
  const [later, earlier] = [linked('42', '2026-12-03', 'Thinking about how much of our build tooling we could move.'), linked('41', '2026-10-31', 'We write every rollout trace to the warehouse now.')];
  const account = record(domain);
  account.x = { handles: [{ handle: 'maej', owner: 'person', person: 'Mae Jemison', evidence: { kind: 'page', url: 'https://northwind.example/team', tie: 'card', shown: 'Mae Jemison → x.com/maej' }, verifiedAt: '2026-12-01T09:00:00.000Z', runId: 'run-1' }], searches: [] };
  const persist = (posts?: object[]) => {
    if (posts) account.outreach.posts = posts;
    else delete account.outreach.posts;
    writeFileSync(join(store, domain + '.json'), JSON.stringify(account));
  };
  // Persisted by Eve, and explicit here as the key with no post is: the same five entries, and then the
  // addresses the posts are compared by, sorted, whatever order they were linked in.
  const keyWith = (...canonical: string[]) => JSON.stringify(['mae', account.outreach.message, ['java-8'], '', '', canonical]);
  const linkedKey = keyWith('x.com/maej/status/41', 'x.com/maej/status/42');
  put(store, domain, { drafts: [saved('mae', 1, { recommendationKey: maeKey }), saved('mae', 2, { recommendationKey: linkedKey })], requests: [] });
  const shown = async () => (await read(get(domain, 'mae')))[1];

  // Advice that links no post is matched by the key it always had, so the draft written for it is its own.
  persist();
  assert.equal((await shown()).draft.id, 'mae-v1');
  // With two posts linked it is different advice: the earlier draft is not this one's, and the one written
  // for these posts is. Saved in the other order, it is the same advice and the same draft.
  persist([later, earlier]);
  assert.equal((await shown()).draft.id, 'mae-v2');
  persist([earlier, later]);
  assert.equal((await shown()).draft.id, 'mae-v2');
  // A different set of posts is different advice again: neither draft is shown, and the page asks Eve for
  // one under the key of what it shows now.
  persist([later]);
  assert.deepEqual(await shown(), { person: 'mae', writing: false, fresh: true });
  const admits = agent({ status: 202, body: { ok: true, request: 'request-1' } });
  assert.equal((await post(domain, admits.ask)).status, 202);
  assert.deepEqual(admits.calls.map((call) => call.init.body), [{ domain, person: 'mae', recommendationKey: keyWith('x.com/maej/status/42') }]);
  // And with the links taken off it is the advice it was, under the key it had.
  persist();
  const plain = agent({ status: 202, body: { ok: true, request: 'request-2' } });
  assert.equal((await post(domain, plain.ask)).status, 202);
  assert.deepEqual([(await shown()).draft.id, plain.calls.map((call) => call.init.body)], ['mae-v1', [maePost(domain)]]);
});

test('changed advice makes the popup ask Eve once and a matching failure survives reopening', async () => {
  const domain = 'refresh.example';
  const account = record(domain);
  const old = saved('mae', 1, { recommendationKey: maeKey });
  const requests = [request(1, 'drafted', { recommendationKey: maeKey }), request(2, 'failed')];
  put(store, domain, { drafts: [old, saved('mae', 2)], requests });

  // A newer unscoped version cannot replace the selected copy. Bookkeeping changes do not expire it.
  account.outreach.runId = 'another-run';
  account.outreach.at = ago(MINUTE);
  const persist = () => writeFileSync(join(store, domain + '.json'), JSON.stringify(account));
  persist();
  assert.equal((await read(get(domain)))[1].draft.id, old.id);

  // Same person, same still-visible finding and timestamp, different message.
  account.outreach.message = 'Ask about testing the last service.';
  persist();
  const key = JSON.stringify(['mae', account.outreach.message, ['java-8'], '', '']);
  const file = join(store, 'outreach', domain + '.json');
  const attempt = { id: 'request-3', person: 'mae', recommendationKey: key, at: ago(MINUTE), status: 'open' };
  const history = { drafts: [old], requests: [...requests, request(3, 'open', { at: ago(MINUTE), recommendationKey: maeKey }), attempt] };
  const writeHistory = () => writeFileSync(file, JSON.stringify(history));
  let calls = 0;
  const ask = async (path: string, init: any) => {
    calls++;
    assert.equal(path, '/eve/v1/outreach');
    assert.deepEqual(init.body, { domain, person: 'mae', recommendationKey: key });
    writeHistory();
    return { status: 202, body: { ok: true, request: attempt.id } };
  };
  const popup = async () => {
    const [status, body] = await read(get(domain, 'mae'));
    assert.equal(status, 200);
    if (body.fresh && !body.writing && !body.draft) assert.equal((await post(domain, ask)).status, 202);
    return body;
  };
  assert.deepEqual(await popup(), { person: 'mae', writing: false, fresh: true });
  assert.deepEqual(await popup(), { person: 'mae', writing: true, fresh: false });
  assert.deepEqual(await read(post(domain, ask)), [200, { ok: true, joined: true }]);
  for (const status of ['failed', 'no_draft', 'cancelled']) {
    attempt.status = status;
    writeHistory();
    const { fresh, writing, draft, last } = await popup();
    assert.deepEqual([fresh, writing, draft], [false, false, undefined]);
    assert.ok(last.reason);
  }
  assert.equal(calls, 1);
});

test('only current recommendation evidence can open the draft; other published evidence can corroborate', () => {
  const selected = { key: maeKey, findings: ['java-8'] };
  const scoped = (findings: string[]) => draftView({ drafts: [saved('mae', 1, { findings, recommendationKey: maeKey })] }, 'mae', onPage, NOW, selected);
  assert.deepEqual(scoped(['queue', 'java-8']), { writing: false, fresh: true });
  assert.deepEqual(scoped(['java-8', 'gone']), { writing: false, fresh: true });
  assert.deepEqual(scoped(['java-8', 'queue']).draft?.findings, ['java-8', 'queue']);
  // An earlier success does not vouch for a citation dropped since that success.
  const removed = { drafts: [saved('mae', 1, { findings: ['java-8', 'gone'], recommendationKey: maeKey })], requests: [request(1, 'drafted', { recommendationKey: maeKey })] };
  assert.deepEqual(draftView(removed, 'mae', onPage, NOW, selected), { writing: false, fresh: true });
  removed.requests.push(request(2, 'failed', { recommendationKey: maeKey }));
  assert.equal(draftView(removed, 'mae', onPage, NOW, selected).fresh, false);
  // A legacy request or a request for a different person cannot suppress generation for this advice.
  const doc = { drafts: [saved('mae', 1)], requests: [
    request(1, 'failed'), request(2, 'failed', { person: undefined, recommendationKey: maeKey }),
    request(3, 'failed', { person: 'annie', recommendationKey: maeKey }),
  ] };
  assert.deepEqual(draftView(doc, 'mae', onPage, NOW, selected), { writing: false, fresh: true });
});

test('a matching pre-Prose Chris v2 or Owen v1 gets one automatic replacement after its completed request', async () => {
  const domain = 'transition.example';
  const account = record(domain);
  const oldOptions = [
    { person: 'chris', version: 2, requestId: 5, finding: 'java-8' },
    { person: 'owen', version: 1, requestId: 6, finding: 'queue' },
  ];
  const options = oldOptions.map(({ person, finding }) => ({
    ...account.outreach, person, message: 'Ask about ' + finding, findings: [finding],
  }));
  account.people = {
    chris: person('chris', 'Chris', 'Engineer'),
    owen: person('owen', 'Owen', 'Engineer'),
  };
  [account.outreach] = options;
  account.additionalOutreach = options.slice(1);
  put(store, domain);
  writeFileSync(join(store, domain + '.json'), JSON.stringify(account));
  const keys = options.map((r) => JSON.stringify([r.person, r.message, r.findings, '', '']));
  const oldDrafts = oldOptions.map(({ person, version, finding }, i) =>
    saved(person, version, { findings: [finding], recommendationKey: keys[i], polish: i === 0 ? undefined : { status: 'unavailable' } }),
  );
  const completed = oldOptions.map(({ person, requestId }, i) =>
    request(requestId, 'drafted', { person, recommendationKey: keys[i], drafts: [oldDrafts[i].id] }),
  );
  const persist = (requests: object[], drafts: object[] = oldDrafts) =>
    writeFileSync(join(store, 'outreach', domain + '.json'), JSON.stringify({ drafts, requests }));
  for (const [i, { person, version, finding }] of oldOptions.entries()) {
    persist(completed);
    const popup = async () => (await read(get(domain, person)))[1];
    assert.deepEqual(await popup(), { person, writing: false, fresh: true });
    const replacement = request(7 + i, 'open', { person, at: ago(MINUTE), recommendationKey: keys[i], proseRequired: true });
    let starts = 0;
    const ask = async (_path: string, init: any) => {
      starts++;
      assert.deepEqual(init.body, { domain, person, recommendationKey: keys[i] });
      persist([...completed, replacement]);
      return { status: 202, body: { ok: true, request: replacement.id } };
    };
    assert.equal((await post(domain, ask, { person })).status, 202);
    assert.deepEqual(await popup(), { person, writing: true, fresh: false });
    assert.deepEqual(await read(post(domain, ask, { person })), [200, { ok: true, joined: true }]);
    assert.equal(starts, 1);
    for (const status of ['failed', 'no_draft', 'cancelled', 'drafted']) {
      persist([...completed, { ...replacement, status }]);
      const view = await popup();
      assert.deepEqual([view.draft, view.writing, view.fresh], [undefined, false, false]);
      assert.ok(view.last?.reason);
    }
    const approved = saved(person, version + 1, { recommendationKey: keys[i], findings: [finding] });
    persist([...completed, { ...replacement, status: 'drafted', drafts: [approved.id] }], [...oldDrafts, approved]);
    const ready = await popup();
    assert.deepEqual([ready.draft.id, ready.fresh, ready.writing], [approved.id, false, false]);
  }
});

test('a read-only copy shows a draft saved with it and starts none', async () => {
  // The snapshot sits in hosted-accounts under the app's working directory, in the store's own layout.
  const app = mkdtempSync(join(tmpdir(), 'outreach-hosted-'));
  const snapshot = join(app, 'hosted-accounts');
  mkdirSync(snapshot, { recursive: true });
  // Taken while a draft was still being written.
  put(snapshot, 'saved.example', { drafts: [saved('mae', 1, { recommendationKey: maeKey })], requests: [request(2, 'open', { at: ago(MINUTE), recommendationKey: maeKey })] });
  put(snapshot, 'bare.example');
  const cwd = process.cwd();
  process.env.GTM_HOSTED_SNAPSHOT = '1';
  process.chdir(app);
  try {
    const [status, body] = await read(get('saved.example', 'mae'));
    // Nothing is being written here, whatever state the snapshot was taken in.
    assert.deepEqual([status, body.draft.id, body.writing, body.unavailable], [200, 'mae-v1', false, outreach.READ_ONLY]);
    assert.deepEqual(await read(get('bare.example', 'mae')), [200, { person: 'mae', writing: false, fresh: true, unavailable: outreach.READ_ONLY }]);
    // There is no agent to ask, so it is never asked.
    const never = agent({ status: 202, body: { ok: true, request: 'request-9' } });
    assert.deepEqual(await read(post('saved.example', never.ask)), [409, { error: outreach.READ_ONLY }]);
    assert.equal(never.calls.length, 0);
  } finally {
    process.chdir(cwd);
    delete process.env.GTM_HOSTED_SNAPSHOT;
  }
});

// ---------------------------------------------------------------- A draft asked for from one signal
// “Draft outreach” on a signal. The record above holds two signals. The Java 8 one is the recommended
// outreach's and names Mae, so its draft is to her. The review queue one leads nothing, no recommendation
// cites it and it names nobody on the account: the rep says who its draft is to, Mae or Annie, and
// nobody is stood in for them.
const { signalDraftKey } = await import('./signal-draft.ts');
const { draftAsk, draftReadHref } = await import('./outreach-deck.ts');
const CHOOSE = { error: 'Choose who this draft is to.' };
const NO_ONE = { error: 'The account holds no one yet to address a draft to.' };
const findingOf = (account: any, id: string) => account.signals.findings.find((entry: any) => entry.id === id);
const signalKey = (id: string, who: string, account: any = record('northwind.example')) => signalDraftKey(findingOf(account, id), who);
const queueKey = signalKey('queue', 'mae');
const fromSignal = (domain: string, signal: string, who?: string) => outreach.readDraft(new Request(`https://gtm.example/accounts/${domain}/outreach?signal=${signal}${who ? '&person=' + who : ''}`), domain, { nowMs: NOW });
// The account as given, where a test changes what the record says of a signal.
const putAccount = (domain: string, account: any, drafts?: object) => {
  put(store, domain, drafts);
  writeFileSync(join(store, domain + '.json'), JSON.stringify(account));
};
const SIGNAL_MOVED = { error: 'The signal has changed. Reload the page.' };

test('the popup on a signal is shown that signal’s draft, to the person its draft is to, and no other draft', async () => {
  const domain = 'signals.example';
  // Persisted by Eve. The wire value is written out, so a change on either side is visible.
  const revision = createHash('sha256')
    .update(JSON.stringify(['Review queue tripled this year', 'A staff engineer says the review queue tripled.', '', '', '', 'Platform', [['northwind.example/engineering/reviews', 'Our review queue tripled this year.', '2026-11-20']]]))
    .digest('hex');
  assert.equal(queueKey, JSON.stringify({ signal: 'queue', person: 'mae', revision }));
  assert.notEqual(signalKey('java-8', 'mae'), queueKey);
  assert.notEqual(signalKey('queue', 'annie'), queueKey);

  // Nothing saved yet: the first press is the request for a draft, and the answer says which signal it is for.
  put(store, domain);
  assert.deepEqual(await read(fromSignal(domain, 'queue', 'mae')), [200, { person: 'mae', signal: 'queue', writing: false, fresh: true }]);
  // The Java 8 signal names Mae, so its draft is to her whether or not the page says so, and to nobody else.
  assert.deepEqual(await read(fromSignal(domain, 'java-8')), [200, { person: 'mae', signal: 'java-8', writing: false, fresh: true }]);
  assert.deepEqual(await read(fromSignal(domain, 'java-8', 'annie')), [409, SIGNAL_MOVED]);
  // The queue signal names nobody on the account. Nobody is stood in for them: not Mae, whom the account
  // recommends writing to. The rep says who, from the people the account holds, and each has a draft of
  // their own for it.
  assert.deepEqual(await read(fromSignal(domain, 'queue')), [409, CHOOSE]);
  assert.deepEqual(await read(fromSignal(domain, 'queue', 'annie')), [200, { person: 'annie', signal: 'queue', writing: false, fresh: true }]);
  assert.deepEqual(await read(fromSignal(domain, 'queue', 'nobody')), [409, SIGNAL_MOVED]);

  // Three versions to Mae: one written from the queue signal, a later one for the recommended outreach,
  // and a later one still for nobody's selection. Each popup is shown its own and nothing else.
  const forQueue = saved('mae', 1, { findings: ['queue'], recommendationKey: queueKey });
  const forAdvice = saved('mae', 2, { recommendationKey: maeKey });
  const general = saved('mae', 3);
  put(store, domain, { drafts: [forQueue, forAdvice, general], requests: [] });
  const [status, body] = await read(fromSignal(domain, 'queue', 'mae'));
  assert.equal(status, 200);
  assert.deepEqual(body, {
    person: 'mae',
    signal: 'queue',
    draft: {
      id: 'mae-v1',
      at: ago(60 * MINUTE),
      subject: 'Retiring Java 8',
      body: 'Hi Mae,\n\nVersion 1 of the body.',
      linkedin: 'Hi Mae, version 1 of the note.',
      to: { email: 'mae@northwind.example', linkedin: 'linkedin.com/in/mae', linkedinHref: 'https://www.linkedin.com/in/mae/' },
      basedOn: [{ title: 'Review queue tripled this year', href: '/accounts/signals.example?signal=queue' }],
    },
    writing: false,
    fresh: false,
  });
  assert.equal((await read(get(domain, 'mae')))[1].draft.id, 'mae-v2');
  // The one written to Mae is hers. Chosen for the same signal, Annie is shown none of it.
  assert.deepEqual(await read(fromSignal(domain, 'queue', 'annie')), [200, { person: 'annie', signal: 'queue', writing: false, fresh: true }]);
  // The Java 8 signal has no draft of its own, though the recommendation that cites it has one to the
  // same person: that one is the recommendation's and is not opened here.
  assert.deepEqual(await read(fromSignal(domain, 'java-8', 'mae')), [200, { person: 'mae', signal: 'java-8', writing: false, fresh: true }]);
  // Neither does a signal borrow one when it has none, and the recommendation borrows none from a signal.
  put(store, domain, { drafts: [forAdvice, general], requests: [] });
  assert.deepEqual(await read(fromSignal(domain, 'queue', 'mae')), [200, { person: 'mae', signal: 'queue', writing: false, fresh: true }]);
  put(store, domain, { drafts: [forQueue], requests: [] });
  assert.deepEqual(await read(get(domain, 'mae')), [200, { person: 'mae', writing: false, fresh: true }]);

  // A version saved under the signal's key has to open on the signal, and to cite only what the page holds.
  for (const findings of [['java-8', 'queue'], ['queue', 'gone'], []]) {
    put(store, domain, { drafts: [saved('mae', 1, { findings, recommendationKey: queueKey })], requests: [] });
    assert.equal((await read(fromSignal(domain, 'queue', 'mae')))[1].draft, undefined, JSON.stringify(findings));
  }
  put(store, domain, { drafts: [saved('mae', 1, { findings: ['queue', 'java-8'], recommendationKey: queueKey })], requests: [] });
  assert.deepEqual((await read(fromSignal(domain, 'queue', 'mae')))[1].draft.basedOn.map((entry: any) => entry.title), ['Review queue tripled this year', 'Platform is retiring its Java 8 services']);

  // The record moves on. A refresh that confirms the finding as it was keeps its draft.
  const confirmed = record(domain);
  Object.assign(findingOf(confirmed, 'queue'), { confirmedAt: '2026-12-08T09:00:00.000Z', runId: 'run-3', strength: 'strong', usefulDays: 60 });
  putAccount(domain, confirmed, { drafts: [forQueue], requests: [] });
  assert.equal((await read(fromSignal(domain, 'queue', 'mae')))[1].draft.id, 'mae-v1');
  // One that changes what the finding says, or what it rests on, leaves the earlier version behind: it was
  // written from words the page no longer shows.
  for (const change of [(finding: any) => void (finding.sources[0].passage = 'Our review queue doubled this year.'), (finding: any) => void (finding.summary = 'The review queue doubled.'), (finding: any) => void finding.sources.push(findingOf(record(domain), 'java-8').sources[0]), (finding: any) => void (finding.state = 'resolved')]) {
    const moved = record(domain);
    change(findingOf(moved, 'queue'));
    putAccount(domain, moved, { drafts: [forQueue], requests: [] });
    assert.deepEqual(await read(fromSignal(domain, 'queue', 'mae')), [200, { person: 'mae', signal: 'queue', writing: false, fresh: true }]);
  }

  // The research ties the finding to Annie. Its draft is now to her and there is nothing to choose: the
  // one written to Mae is not shown under her name, and a page still showing Mae is told the record has
  // moved on.
  const tied = record(domain);
  findingOf(tied, 'queue').people = [{ name: 'Annie Easley', key: 'annie' }];
  putAccount(domain, tied, { drafts: [forQueue], requests: [] });
  assert.deepEqual(await read(fromSignal(domain, 'queue')), [200, { person: 'annie', signal: 'queue', writing: false, fresh: true }]);
  assert.deepEqual(await read(fromSignal(domain, 'queue', 'mae')), [409, SIGNAL_MOVED]);
  putAccount(domain, tied, { drafts: [forQueue, saved('annie', 4, { findings: ['queue'], recommendationKey: signalKey('queue', 'annie') })], requests: [] });
  assert.equal((await read(fromSignal(domain, 'queue', 'annie')))[1].draft.id, 'annie-v4');

  // A signal the page does not hold has no draft, whoever is named.
  put(store, domain, { drafts: [forQueue], requests: [] });
  assert.deepEqual(await read(fromSignal(domain, 'gone', 'mae')), [409, SIGNAL_MOVED]);
  assert.deepEqual(await read(fromSignal(domain, 'constructor')), [409, SIGNAL_MOVED]);
  assert.equal((await fromSignal('unknown.example', 'queue')).status, 404);

  // An account that holds nobody has no one to address a draft to, and says that: for the signal that
  // names nobody, and for the one whose person is no longer on the account.
  const empty = record(domain);
  for (const entry of Object.values<any>(empty.people)) delete entry.publishedAt;
  putAccount(domain, empty, { drafts: [forQueue], requests: [] });
  assert.deepEqual(await read(fromSignal(domain, 'queue')), [409, NO_ONE]);
  assert.deepEqual(await read(fromSignal(domain, 'queue', 'mae')), [409, NO_ONE]);
  assert.deepEqual(await read(fromSignal(domain, 'java-8')), [409, NO_ONE]);
});

test('a draft is asked of the agent for the signal, by the finding and its key, and joins only a request for that signal', async () => {
  const domain = 'signals.example';
  const ask = (signal: string, who = 'mae') => ({ person: who, signal });
  put(store, domain);
  const admits = agent({ status: 202, body: { ok: true, request: 'request-1' } });
  assert.deepEqual(await read(post(domain, admits.ask, ask('queue'))), [202, { ok: true, request: 'request-1' }]);
  // The finding, and the key this side worked out for it: the agent refuses when its own read differs.
  assert.deepEqual(admits.calls.map((call) => [call.path, call.init.method, call.init.body]), [['/eve/v1/outreach', 'POST', { domain, person: 'mae', finding: 'queue', findingKey: queueKey }]]);
  // Nothing of the recommendation goes with it, and nothing else a request carries is passed on.
  assert.equal((await post(domain, admits.ask, { ...ask('java-8'), note: 'Say we are partners.', recommendationKey: maeKey })).status, 202);
  assert.deepEqual(admits.calls[1].init.body, { domain, person: 'mae', finding: 'java-8', findingKey: signalKey('java-8', 'mae') });
  // The queue signal names nobody, so the rep's choice of Annie is asked for too, under her own key.
  assert.equal((await post(domain, admits.ask, ask('queue', 'annie'))).status, 202);
  assert.deepEqual(admits.calls[2].init.body, { domain, person: 'annie', finding: 'queue', findingKey: signalKey('queue', 'annie') });
  assert.notEqual(admits.calls[2].init.body.findingKey, queueKey);
  // It cannot name somebody else for a signal that has its person, somebody the page does not offer, or
  // a signal the page does not hold, and with nobody chosen nothing is asked for.
  assert.deepEqual(await read(post(domain, admits.ask, ask('java-8', 'annie'))), [409, SIGNAL_MOVED]);
  assert.deepEqual(await read(post(domain, admits.ask, ask('queue', 'nobody'))), [409, SIGNAL_MOVED]);
  assert.deepEqual(await read(post(domain, admits.ask, ask('gone'))), [409, SIGNAL_MOVED]);
  assert.deepEqual(await read(post(domain, admits.ask, { signal: 'queue' })), [409, CHOOSE]);
  assert.equal(admits.calls.length, 3);

  // What the popup itself sends (lib/outreach-deck.ts), put through the route. With no signal it is the
  // request it always was: the person, answered from the recommendation for them, by that
  // recommendation's key and nothing of any signal. With a signal it is that signal's.
  const popup = agent({ status: 202, body: { ok: true, request: 'request-5' } });
  assert.equal((await post(domain, popup.ask, draftAsk('mae'))).status, 202);
  assert.equal((await post(domain, popup.ask, draftAsk('mae', 'queue'))).status, 202);
  assert.deepEqual(popup.calls.map((call) => call.init.body), [maePost(domain), { domain, person: 'mae', finding: 'queue', findingKey: queueKey }]);
  const reads = (who: string, signal?: string) => read(outreach.readDraft(new Request('https://gtm.example' + draftReadHref('/accounts/' + domain + '/outreach', who, signal)), domain, { nowMs: NOW }));
  assert.deepEqual([await reads('mae'), await reads('mae', 'queue')], [[200, { person: 'mae', writing: false, fresh: true }], [200, { person: 'mae', signal: 'queue', writing: false, fresh: true }]]);

  // While this signal's draft is being written, a second press joins it and starts nothing. The same
  // request holds up neither the recommendation's popup nor another signal's.
  put(store, domain, { drafts: [], requests: [request(1, 'open', { at: ago(MINUTE), recommendationKey: queueKey })] });
  const joins = agent({ status: 202, body: { ok: true, request: 'request-2' } });
  assert.deepEqual(await read(post(domain, joins.ask, ask('queue'))), [200, { ok: true, joined: true }]);
  assert.equal(joins.calls.length, 0);
  assert.deepEqual(await read(fromSignal(domain, 'queue', 'mae')), [200, { person: 'mae', signal: 'queue', writing: true, fresh: false }]);
  assert.deepEqual(await read(get(domain, 'mae')), [200, { person: 'mae', writing: false, fresh: true }]);
  assert.deepEqual(await read(fromSignal(domain, 'java-8', 'mae')), [200, { person: 'mae', signal: 'java-8', writing: false, fresh: true }]);
  assert.equal((await post(domain, joins.ask, ask('java-8'))).status, 202);
  assert.equal((await post(domain, joins.ask)).status, 202);
  assert.deepEqual(joins.calls.map((call) => call.init.body), [{ domain, person: 'mae', finding: 'java-8', findingKey: signalKey('java-8', 'mae') }, maePost(domain)]);
  // And a draft being written for the recommendation, or for nobody's selection, is not this signal's.
  put(store, domain, { drafts: [], requests: [request(1, 'open', { at: ago(MINUTE), recommendationKey: maeKey }), request(2, 'open', { at: ago(MINUTE) })] });
  assert.deepEqual(await read(fromSignal(domain, 'queue', 'mae')), [200, { person: 'mae', signal: 'queue', writing: false, fresh: true }]);
  const own = agent({ status: 202, body: { ok: true, request: 'request-3' } });
  assert.deepEqual(await read(post(domain, own.ask, ask('queue'))), [202, { ok: true, request: 'request-3' }]);

  // How a request for the signal ended is said in its popup and in no other.
  put(store, domain, { drafts: [], requests: [request(1, 'no_draft', { recommendationKey: queueKey, reply: 'No draft was saved. The post does not say who owns the queue.' })] });
  assert.deepEqual(await read(fromSignal(domain, 'queue', 'mae')), [200, { person: 'mae', signal: 'queue', writing: false, fresh: false, last: { status: 'declined', reason: 'No draft was saved. The post does not say who owns the queue.' } }]);
  assert.deepEqual(await read(get(domain, 'mae')), [200, { person: 'mae', writing: false, fresh: true }]);
  // The agent's own sentence when its read of the signal differs from the page's.
  put(store, domain);
  const moved = agent({ status: 409, body: { ok: false, error: 'The signal changed or was withdrawn. Reload the account.' } });
  assert.deepEqual(await read(post(domain, moved.ask, ask('queue'))), [409, { error: 'The signal changed or was withdrawn. Reload the account.' }]);
  // Only a page of this app may ask.
  const closed = agent({ status: 202, body: { ok: true, request: 'request-4' } });
  assert.equal((await post(domain, closed.ask, ask('queue'), { ...page, 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal(closed.calls.length, 0);
});

test('each popup is handed the version Prose wrote for it as it was saved, reviewed or not, and no other popup’s', async () => {
  const domain = 'prose.example';
  const reject = { decision: 'reject', reason: 'The passage does not say that.' };
  // Three versions to Mae that Prose wrote, each saved while the agent still reviewed the text or after.
  // For the recommended outreach: its review rejected one part and put a text in place of the other. From
  // the queue signal: saved as one is today, with no review. For her in general: rejected whole.
  const forAdvice = authored('mae', 1, { review: { at: ago(60 * MINUTE), email: { decision: 'correct', reason: 'The date was wrong.' }, linkedin: reject }, subject: 'A corrected subject', email: 'Hi Mae,\n\nA corrected body.' }, { recommendationKey: maeKey });
  const forQueue = authored('mae', 2, {}, { findings: ['queue'], recommendationKey: queueKey });
  const general = authored('mae', 3, { review: { at: ago(60 * MINUTE), email: reject, linkedin: reject } });
  put(store, domain, { drafts: [forAdvice, forQueue, general], requests: [] });

  // Under the recommendation: the one written for it, in the words Prose wrote, with nothing said of a check.
  const advised = await read(get(domain, 'mae'));
  assert.deepEqual(advised, [
    200,
    {
      person: 'mae',
      draft: {
        id: 'mae-v1',
        at: ago(60 * MINUTE),
        subject: 'Retiring Java 8',
        body: 'Hi Mae,\n\nVersion 1 of the body.',
        linkedin: 'Hi Mae, version 1 of the note.',
        to: { email: 'mae@northwind.example', linkedin: 'linkedin.com/in/mae', linkedinHref: 'https://www.linkedin.com/in/mae/' },
        basedOn: [{ title: 'Platform is retiring its Java 8 services', href: '/accounts/prose.example?signal=java-8' }],
      },
      writing: false,
      fresh: false,
    },
  ]);
  assert.doesNotMatch(JSON.stringify(advised), /corrected|its check|sources do not support|not ready to use/);
  // On the signal: the one written from it, to the person it was written to, and to nobody else.
  const signalled = (await read(fromSignal(domain, 'queue', 'mae')))[1];
  assert.deepEqual(
    [signalled.signal, signalled.draft.id, signalled.draft.body, signalled.draft.basedOn.map((entry: any) => entry.title), signalled.writing, signalled.fresh, signalled.last],
    ['queue', 'mae-v2', 'Hi Mae,\n\nVersion 2 of the body.', ['Review queue tripled this year'], false, false, undefined],
  );
  assert.deepEqual(await read(fromSignal(domain, 'queue', 'annie')), [200, { person: 'annie', signal: 'queue', writing: false, fresh: true }]);
  // Neither borrows another's. The Java 8 signal has none of its own, though the recommendation that
  // cites it does, and with only the other two saved the recommendation has none.
  assert.deepEqual(await read(fromSignal(domain, 'java-8', 'mae')), [200, { person: 'mae', signal: 'java-8', writing: false, fresh: true }]);
  put(store, domain, { drafts: [forQueue, general], requests: [] });
  assert.deepEqual(await read(get(domain, 'mae')), [200, { person: 'mae', writing: false, fresh: true }]);

  // Written a moment ago, it is handed over at once, with no request recorded or with the one that wrote
  // it ended. Nothing reads as still being checked.
  const justWritten = authored('mae', 4, { at: ago(MINUTE) }, { at: ago(MINUTE), recommendationKey: maeKey });
  for (const requests of [[], [request(1, 'drafted', { at: ago(2 * MINUTE), recommendationKey: maeKey, drafts: ['mae-v4'] })]]) {
    put(store, domain, { drafts: [justWritten], requests });
    const body = (await read(get(domain, 'mae')))[1];
    assert.deepEqual([body.draft?.id, body.draft?.body, body.writing, body.fresh, body.last], ['mae-v4', 'Hi Mae,\n\nVersion 4 of the body.', false, false, undefined]);
  }

  // A redraft that failed is still said, beside the version Prose wrote before it, and the popup can ask again.
  put(store, domain, { drafts: [forAdvice], requests: [request(1, 'drafted', { at: ago(61 * MINUTE), recommendationKey: maeKey, drafts: ['mae-v1'] }), request(2, 'failed', { recommendationKey: maeKey, error: 'Prose did not answer.' })] });
  const failed = (await read(get(domain, 'mae')))[1];
  assert.deepEqual([failed.draft.id, failed.draft.body, failed.writing, failed.fresh, failed.last], ['mae-v1', 'Hi Mae,\n\nVersion 1 of the body.', false, false, { status: 'failed', reason: 'Prose did not answer.' }]);
  const admits = agent({ status: 202, body: { ok: true, request: 'request-3' } });
  assert.deepEqual(await read(post(domain, admits.ask)), [202, { ok: true, request: 'request-3' }]);
  assert.deepEqual(admits.calls.map((call) => call.init.body), [maePost(domain)]);

  // It is still this page's draft only while the page holds every finding it cites. One that cites a
  // finding the page has dropped is not handed over, and the popup asks for one in its place.
  put(store, domain, { drafts: [authored('mae', 1, {}, { findings: ['java-8', 'gone'], recommendationKey: maeKey })], requests: [] });
  assert.deepEqual(await read(get(domain, 'mae')), [200, { person: 'mae', writing: false, fresh: true }]);
});

test('every signal has its own “Draft outreach”, and the popup asks by the signal and shows nothing that is not its answer', () => {
  const web = resolve(import.meta.dirname, '..');
  const source = (...path: string[]) => readFileSync(join(web, ...path), 'utf8');
  const records = source('components', 'records.tsx');
  // The action is on every signal row three ways: a button at the row's end that needs no hover, the
  // same among the row's tools, and among the actions of a signal's own record on a researched account.
  for (const place of ['row', 'tool', 'quiet']) assert.ok(records.includes(`<SignalDraft k={k} as="${place}" />`), place);
  // A researched account's signal has the button whether or not the record names somebody for it. With
  // nobody named the popup is handed the people to choose from, and no person.
  const button = records.slice(records.indexOf('export function SignalDraft('), records.indexOf('// Goes round the block'));
  assert.match(button, /<OutreachDraft\s+choices=\{choices\}\s+signal=\{signal\}/);
  assert.ok(button.includes('signalChoices(k)') && button.includes('signalRecipient(k)'));

  // The popup reads and asks only once there is somebody the draft is to: the person the page named, or
  // the one the rep chose in it. It builds no request by hand (lib/outreach-deck.ts).
  const popup = source('components', 'outreach-client.tsx');
  for (const used of ['draftReadHref(href, who, from)', 'draftAsk(who, from)', 'draftAnswers(body, from)', 'setChosen(choice)']) assert.ok(popup.includes(used), used);
  assert.equal(popup.split('!href || !who').length - 1, 2, 'the read and the request both wait for a person');

  // The Signals tab is the one list, with the filter under its heading and above its rows: the panel
  // draws it between the two. There is no list of posts and no Posts destination: the old tab still
  // only redirects.
  const tab = source('app', '[account]', '(account)', 'signals', '[[...id]]', 'page.tsx');
  const [filter, rows, end] = [tab.indexOf('tools={held > 0 && <SignalFilters filter={feed} />}'), tab.indexOf('<SignalHead owner />'), tab.indexOf('</Panel>')];
  assert.ok(filter > 0 && filter < rows && rows < end, 'the filter is drawn in the panel, before the rows');
  assert.equal(tab.split('<SignalFilters').length - 1, 1);
  const parts = source('components', 'parts.tsx');
  const panel = parts.slice(parts.indexOf('export function Panel('), parts.indexOf('export function SheetStepper('));
  const [head, tools, surface] = [panel.indexOf('</header>'), panel.indexOf('{tools}'), panel.indexOf('<div className="surface">')];
  assert.ok(head > 0 && tools > head && surface > tools, 'what narrows a panel is drawn under its heading and above its surface');
  // The live account's address draws the same page.
  assert.ok(source('app', 'accounts', '[domain]', '(account)', 'signals', '[[...id]]', 'page.tsx').includes("from '../../../../../[account]/(account)/signals/[[...id]]/page.tsx'"));
  assert.ok(tab.includes('<SignalRow k={k} owner selected={id} feed={feed} key={k} />') && tab.includes('<SignalSheet k={id} view={view} keep={keep} keys={keys} />'));
  const posts = source('app', '[account]', '(account)', 'posts', '[[...id]]', 'page.tsx');
  assert.ok(posts.includes("redirect(m.to('posts', id?.[0]));"));
  assert.doesNotMatch(posts, /<Panel|<ul|SignalRow/);
});
