// Checks for “Saved draft” on a person's record of a researched account: the read of the draft saved for
// one person in general, written for no recommendation and no signal (lib/outreach-person.ts). Run with
// `npm test`. Nothing here leaves the process: the store is a temporary folder and no agent is asked.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

const store = mkdtempSync(join(tmpdir(), 'outreach-person-test-'));
process.env.ACCOUNT_STORE_DIR = store;
for (const name of ['GTM_HOSTED_SNAPSHOT', 'ACCOUNT_STORE', 'VERCEL', 'NEXT_PUBLIC_LOGO_CLIENT_ID']) delete process.env[name];
const { readPersonDraft } = await import('./outreach-person.ts');
const { readDraft } = await import('./outreach.ts');
const { signalDraftKey } = await import('./signal-draft.ts');
const { draftReadHref } = await import('./outreach-deck.ts');

const NOW = Date.parse('2026-12-08T12:00:00.000Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const MINUTE = 60_000;

// ---------------------------------------------------------------- The account
// A researched account in the shape the agent saves (apps/agent/lib/store.ts). It recommends writing to
// Mae. Annie is published and recommended for nothing. Dorothy was found and never published.
const field = (status: string, value?: string) => ({ status, value });
const person = (key: string, name: string, title: string, over: object = {}) => ({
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
  ...over,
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
  people: {
    mae: person('mae', 'Mae Jemison', 'VP of Engineering'),
    annie: person('annie', 'Annie Easley', 'Head of Developer Productivity'),
    dorothy: person('dorothy', 'Dorothy Vaughan', 'Engineering Manager', { publishedAt: undefined }),
  },
  searches: [{ at: '2026-12-07T10:00:30.000Z', question: 'Who evaluates developer tooling?', roles: ['Developer Productivity'], found: 3, newPeople: 3 }],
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
// The two keys a version can carry, as the agent saves them. A version for the person in general has none.
const adviceKey = JSON.stringify(['mae', 'Mae leads engineering and set the retirement date. Ask how the last services are staffed.', ['java-8'], '', '']);
const queueKey = signalDraftKey(record('northwind.example').signals.findings[1], 'mae');

// ---------------------------------------------------------------- The saved document
// A version Prose wrote (apps/agent/lib/outreach.ts), as one was saved while the agent still reviewed
// the text: `written` holds that review of each part. No read takes it into account any more, and a
// version saved today has none.
const APPROVED = { at: ago(60 * MINUTE), email: { decision: 'approve', reason: 'Each statement is the passage’s.' }, linkedin: { decision: 'approve', reason: 'Each statement is the passage’s.' } };
const version = (who: string, n: number, over: object = {}) => ({
  id: `${who}-v${n}`,
  person: who,
  version: n,
  at: ago(60 * MINUTE),
  to: { name: 'A person', title: 'A title', email: who + '@northwind.example', linkedinUrl: 'https://www.linkedin.com/in/' + who + '/' },
  email: { subject: 'Retiring Java 8', body: `Hello,\n\nVersion ${n} of the body.` },
  linkedin: `Hello, version ${n} of the note.`,
  findings: ['java-8'],
  feedback: [],
  written: { by: 'Prose', at: ago(60 * MINUTE), asks: 2, review: APPROVED },
  ...over,
});
const request = (id: number, status: string, over: object = {}) => ({ id: 'request-' + id, at: ago(30 * MINUTE), kind: 'draft', status, drafts: [], ...over });
const put = (domain: string, drafts?: object) => {
  writeFileSync(join(store, domain + '.json'), JSON.stringify(record(domain)));
  mkdirSync(join(store, 'outreach'), { recursive: true });
  if (drafts) writeFileSync(join(store, 'outreach', domain + '.json'), JSON.stringify({ domain, ...drafts }));
  else rmSync(join(store, 'outreach', domain + '.json'), { force: true });
};
const read = async (response: Response | Promise<Response>) => {
  const answered = await response;
  return [answered.status, await answered.json()] as [number, any];
};
const address = (domain: string, query: string) => `https://gtm.example/accounts/${domain}/outreach${query}`;
const general = (domain: string, who?: string) => readPersonDraft(new Request(address(domain, '/person' + (who ? '?person=' + who : ''))), domain, { nowMs: NOW });
const recommended = (domain: string, who: string) => readDraft(new Request(address(domain, '?person=' + who)), domain, { nowMs: NOW });
const fromSignal = (domain: string, signal: string, who: string) => readDraft(new Request(address(domain, `?signal=${signal}&person=${who}`)), domain, { nowMs: NOW });

test('a person’s record opens the draft saved for them in general, as it was saved, and no draft of a recommendation or a signal', async () => {
  const domain = 'people.example';
  // Three versions to Mae: one for her in general, then one for the recommended outreach, then one from
  // the queue signal. And one to Annie in general, whom the page recommends for nothing.
  put(domain, { drafts: [version('mae', 1), version('mae', 2, { recommendationKey: adviceKey }), version('mae', 3, { findings: ['queue'], recommendationKey: queueKey }), version('annie', 4)], requests: [] });
  const [status, body] = await read(general(domain, 'mae'));
  assert.equal(status, 200);
  // The earliest of the three, since it is the only one with no key: the words Prose wrote, unchanged.
  assert.deepEqual(body, {
    person: 'mae',
    scope: 'person',
    draft: {
      id: 'mae-v1',
      at: ago(60 * MINUTE),
      subject: 'Retiring Java 8',
      body: 'Hello,\n\nVersion 1 of the body.',
      linkedin: 'Hello, version 1 of the note.',
      to: { email: 'mae@northwind.example', linkedin: 'linkedin.com/in/mae', linkedinHref: 'https://www.linkedin.com/in/mae/' },
      basedOn: [{ title: 'Platform is retiring its Java 8 services', href: '/accounts/people.example?signal=java-8' }],
    },
    writing: false,
    fresh: false,
  });
  // The other two popups still open their own, and neither opens this one.
  assert.equal((await read(recommended(domain, 'mae')))[1].draft.id, 'mae-v2');
  assert.equal((await read(fromSignal(domain, 'queue', 'mae')))[1].draft.id, 'mae-v3');
  // A published person the page recommends for nothing has theirs too. The recommendation's read still
  // refuses them, as it did.
  assert.equal((await read(general(domain, 'annie')))[1].draft.id, 'annie-v4');
  assert.equal((await recommended(domain, 'annie')).status, 409);

  // With only keyed versions saved for Mae, her record opens none of them.
  put(domain, { drafts: [version('mae', 2, { recommendationKey: adviceKey }), version('mae', 3, { findings: ['queue'], recommendationKey: queueKey })], requests: [] });
  assert.deepEqual(await read(general(domain, 'mae')), [200, { person: 'mae', scope: 'person', writing: false, fresh: false }]);
});

test('the read names a published person of a saved account and answers nobody else', async () => {
  const domain = 'refused.example';
  put(domain, { drafts: [version('mae', 1), version('dorothy', 2)], requests: [] });
  const GONE = { error: 'This person is no longer on the account. Reload the page.' };
  // Nobody named, somebody the account does not hold, and somebody it found and never published, whose
  // saved version is shown to no one.
  assert.deepEqual(await read(general(domain)), [409, GONE]);
  assert.deepEqual(await read(general(domain, 'nobody')), [409, GONE]);
  assert.deepEqual(await read(general(domain, 'dorothy')), [409, GONE]);
  // An address that names no saved account, or no domain at all.
  assert.equal((await general('unknown.example', 'mae')).status, 404);
  assert.equal((await general('%E0%A4%A', 'mae')).status, 404);
  // No answer is ever kept by a browser or a cache.
  assert.equal((await general(domain, 'mae')).headers.get('cache-control'), 'no-store');
  // A document that cannot be read is a failure, never a person with no draft.
  writeFileSync(join(store, 'outreach', domain + '.json'), '{ half a doc');
  assert.deepEqual(await read(general(domain, 'mae')), [502, { error: 'The saved drafts could not be read.' }]);
});

test('what Prose wrote for the person is shown as it was saved, whatever a review left on the record', async () => {
  const domain = 'written.example';
  const ORIGINAL = ['Retiring Java 8', 'Hello,\n\nVersion 1 of the body.', 'Hello, version 1 of the note.'];
  const wrote = (written: object, over: object = {}) => version('annie', 1, { written: { by: 'Prose', at: ago(60 * MINUTE), asks: 2, ...written }, ...over });
  const reject = { decision: 'reject', reason: 'The passage does not say that.' };
  const correct = { decision: 'correct', reason: 'The date was wrong.' };
  // What a correction left beside the original, on versions saved while there was a review.
  const variant = { subject: 'A corrected subject', email: 'Hello,\n\nA corrected body.', linkedin: 'A corrected note.' };
  const cases: [string, object][] = [
    ['never reviewed', wrote({ review: undefined })],
    // Moments old and unreviewed: nothing is waited on, so it is not read as a draft still being written.
    ['never reviewed, just written', wrote({ at: ago(MINUTE), review: undefined }, { at: ago(MINUTE) })],
    ['one part rejected', wrote({ review: { ...APPROVED, linkedin: reject } })],
    ['both parts rejected', wrote({ review: { ...APPROVED, email: reject, linkedin: reject } })],
    ['corrected', wrote({ review: { ...APPROVED, email: correct, linkedin: correct }, ...variant })],
    ['one part corrected and the other rejected', wrote({ review: { ...APPROVED, email: correct, linkedin: reject }, ...variant })],
    ['never reviewed, with a corrected text on the record', wrote({ review: undefined, ...variant })],
  ];
  for (const [name, latest] of cases) {
    put(domain, { drafts: [latest], requests: [] });
    const [status, body] = await read(general(domain, 'annie'));
    assert.deepEqual([status, body.draft?.id, body.draft?.subject, body.draft?.body, body.draft?.linkedin, body.writing, body.fresh, body.last], [200, 'annie-v1', ...ORIGINAL, false, false, undefined], name);
  }

  // The whole answer for one a review rejected: the same as for one it approved, with the saved words.
  put(domain, { drafts: [wrote({ review: { ...APPROVED, linkedin: reject } })], requests: [] });
  assert.deepEqual(await read(general(domain, 'annie')), [
    200,
    {
      person: 'annie',
      scope: 'person',
      draft: {
        id: 'annie-v1',
        at: ago(60 * MINUTE),
        subject: 'Retiring Java 8',
        body: 'Hello,\n\nVersion 1 of the body.',
        linkedin: 'Hello, version 1 of the note.',
        to: { email: 'annie@northwind.example', linkedin: 'linkedin.com/in/annie', linkedinHref: 'https://www.linkedin.com/in/annie/' },
        basedOn: [{ title: 'Platform is retiring its Java 8 services', href: '/accounts/written.example?signal=java-8' }],
      },
      writing: false,
      fresh: false,
    },
  ]);

  // As saved, to the character: nothing is trimmed from a part and nothing is put in its place.
  const spaced = { subject: 'Retiring Java 8 ', body: 'Hello,\n\nKept as it was saved.\n' };
  put(domain, { drafts: [wrote({ review: { ...APPROVED, email: correct }, ...variant }, { email: spaced, linkedin: 'Hello, kept as saved.\n' })], requests: [] });
  const kept = (await read(general(domain, 'annie')))[1].draft;
  assert.deepEqual([kept.subject, kept.body, kept.linkedin], ['Retiring Java 8 ', 'Hello,\n\nKept as it was saved.\n', 'Hello, kept as saved.\n']);

  // The latest version saved for the person in general is the one shown, reviewed or not.
  put(domain, { drafts: [version('annie', 1), version('annie', 2, { written: { by: 'Prose', at: ago(60 * MINUTE), asks: 1 } })], requests: [] });
  assert.equal((await read(general(domain, 'annie')))[1].draft.id, 'annie-v2');
});

test('the read starts nothing and never says a draft is owed', async () => {
  const domain = 'states.example';
  // Nothing saved and nothing asked. The other popups read that as the cue to ask for a draft. This one
  // has no request to make, so it is never told so.
  put(domain);
  assert.deepEqual(await read(general(domain, 'annie')), [200, { person: 'annie', scope: 'person', writing: false, fresh: false }]);
  assert.equal((await read(recommended(domain, 'mae')))[1].fresh, true);

  // A draft being written for the person in general, as one asked for in a Slack thread is, is said to be.
  // One being written for a recommendation is not this draft.
  put(domain, { drafts: [], requests: [request(1, 'open', { at: ago(MINUTE), person: 'annie' }), request(2, 'open', { at: ago(MINUTE), person: 'mae', recommendationKey: adviceKey })] });
  assert.deepEqual(await read(general(domain, 'annie')), [200, { person: 'annie', scope: 'person', writing: true, fresh: false }]);
  assert.equal((await read(general(domain, 'mae')))[1].writing, false);

  // How the last request for one ended is passed on in the agent's own words.
  put(domain, { drafts: [], requests: [request(1, 'no_draft', { person: 'annie', reply: 'No draft was saved. Nothing current names Annie.' })] });
  assert.deepEqual((await read(general(domain, 'annie')))[1].last, { status: 'declined', reason: 'No draft was saved. Nothing current names Annie.' });
});

test('the address the popup reads by opens the draft of a person whose key is their profile’s, from the inspector or from their own page', async () => {
  const domain = 'profile.example';
  // A key as the research makes one from a LinkedIn profile: a name and the profile's number.
  const key = 'grace-hopper-188885103';
  const account = record(domain);
  account.people[key] = person(key, 'Grace Hopper', 'Staff Engineer');
  put(domain, { drafts: [version(key, 1, { written: { by: 'Prose', at: ago(60 * MINUTE), asks: 1 } }), version('mae', 2)], requests: [] });
  writeFileSync(join(store, domain + '.json'), JSON.stringify(account));
  // Both buttons hand the popup the same route under the account, and the popup adds the person
  // (draftReadHref in lib/outreach-deck.ts). The page is at /accounts/<domain>/people/<key>.
  const href = draftReadHref('/accounts/' + domain + '/outreach/person', key);
  assert.equal(href, '/accounts/profile.example/outreach/person?person=grace-hopper-188885103');
  const [status, body] = await read(readPersonDraft(new Request('https://gtm.example' + href), domain, { nowMs: NOW }));
  assert.deepEqual([status, body.person, body.scope, body.draft?.id, body.draft?.body, body.draft?.to.email, body.writing, body.fresh], [200, key, 'person', key + '-v1', 'Hello,\n\nVersion 1 of the body.', key + '@northwind.example', false, false]);
});

test('“Saved draft” is on a person’s record and on their own page, reads by its own route, and asks the agent for nothing', () => {
  const web = resolve(import.meta.dirname, '..');
  const text = (...path: string[]) => readFileSync(join(web, ...path), 'utf8');
  // The route answers a read and nothing else, and the code behind it has no way to the agent.
  const route = text('app', 'accounts', '[domain]', 'outreach', 'person', 'route.ts');
  assert.match(route, /export const GET = async \(request: Request, \{ params \}: Context\) => readPersonDraft\(/);
  assert.doesNotMatch(route, /export const (POST|PUT|PATCH|DELETE)\b/);
  assert.doesNotMatch(text('lib', 'outreach-person.ts'), /askAgent|startDraft/);

  // The button is among the actions of a person's record on a researched account, and names that route.
  const records = text('components', 'records.tsx');
  const body = records.slice(records.indexOf('function PersonBody('), records.indexOf('function OverviewPerson('));
  assert.ok(body.includes('<PersonDraft k={k} />'));
  const button = records.slice(records.indexOf('function PersonDraft('), records.indexOf('// Goes round the block'));
  assert.ok(button.includes('if (!account.live) return null;'));
  assert.ok(button.includes('<OutreachDraft person={k} ') && button.includes("href={base + '/outreach/person'} savedOnly />"));

  // The person's own page draws its own header and none of the record's, so the same button is there
  // too: once, among the header's actions, after the sample account's two draft links, which it leaves
  // as they were. It is the one component, so the sample account has no button on either.
  assert.ok(records.includes('export function PersonDraft({ k }: { k: string }) {'));
  assert.equal(records.split('function PersonDraft(').length - 1, 1);
  const page = text('app', '[account]', 'people', '[id]', 'page.tsx');
  assert.match(page, /import \{[^}]*\bPersonDraft\b[^}]*\} from '\.\.\/\.\.\/\.\.\/\.\.\/components\/records\.tsx';/);
  assert.equal(page.split('<PersonDraft').length - 1, 1);
  const head = page.slice(page.indexOf('<div className="head-actions">'), page.indexOf('</header>'));
  const [links, saved] = [head.indexOf('<DraftLinks k={k} stay keep={list} from={from} />'), head.indexOf('<PersonDraft k={k} />')];
  assert.ok(links > 0 && saved > links, 'the button is in the header’s actions, after the draft links');
  // A researched account's address draws that same page.
  assert.ok(text('app', 'accounts', '[domain]', 'people', '[id]', 'page.tsx').includes("export { default, generateMetadata } from '../../../../[account]/people/[id]/page.tsx';"));

  // The popup it opens asks for nothing: no first request, no “Redraft” and no “Write draft”. It opens no
  // send review either. A review is asked for by person and is made of the latest version saved for
  // them, which can be a recommendation's or a signal's, so it is never offered beside this version.
  const popup = text('components', 'outreach-client.tsx');
  assert.ok(popup.includes('const canAsk = Boolean(href) && !savedOnly && !view?.unavailable;'));
  assert.ok(popup.includes('const first = Boolean(view?.fresh && !view.draft && !view.writing && canAsk);'));
  assert.match(popup, /\{canAsk && \(\s*<button type="button" className="btn lg" onClick=\{\(\) => void start\(\)\}>\s*Redraft/);
  // Every place the popup asks for a review, and every other way it starts a draft, is behind that.
  assert.equal(popup.split('askForReview(').length - 1, 1);
  const review = popup.slice(popup.indexOf('{canAsk && canSend && ('), popup.indexOf('<CopyButton key={channel}'));
  assert.ok(review.includes('askForReview(person)') && review.includes('Review and send'));
  const empty = popup.slice(popup.indexOf('else if (savedOnly)'), popup.indexOf('const to = shown?.to;'));
  assert.ok(empty.indexOf('else if (savedOnly)') < empty.indexOf('Try again') && empty.indexOf('else if (savedOnly)') < empty.indexOf('Write draft'));
});
