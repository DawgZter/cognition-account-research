// Checks that account search (Command-K) finds a post on X by words that are in the post and not in the
// passage a signal cites from it. Run with `node --test lib/source-coverage.test.ts`. No server is involved.
//
// The agent keeps a post's own words in two places. `signals.receipts` holds what X returned for it: the
// provider ("X"), the address, its canonical form, the kind, the text and the author's name (saveReceipts
// in apps/agent/lib/signals.ts). That is what search reads (xPosts in lib/live-model.ts). `x.searches`
// keeps the raw result of the search that found it, and is not read: a receipt is taken out when X later
// shows the post on another account, and the raw result stays as it was saved.
//
// Everything here goes the way the page does: the saved record through fromLive, createModel, the index
// handed to the dialog, and searchOrder over it. The record is made up, in the shape the agent saves. The
// words searched for are in a post's receipt and its raw result and nowhere else on the record.
//
// Whose words a post is, is the rule in lib/x-authorship.ts and not what any saved row says: a post is
// somebody's only on the handle its address names, while the account holds that handle on evidence that
// stands, and when X returned it under that person's name.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Model, SearchEntry } from './model.ts';

delete process.env.GTM_HOSTED_SNAPSHOT;
delete process.env.NEXT_PUBLIC_LOGO_CLIENT_ID;
const { fromLive } = await import('./live-model.ts');
const { createModel } = await import('./model.ts');
const { searchOrder } = await import('./search.ts');

// ---------------------------------------------------------------- The saved record
// The day the record is read: the day after its run, so every finding on it still stands.
const NOW = Date.UTC(2026, 11, 9);
const field = (status: string, value?: string, extra: object = {}) => ({ status, value, ...extra });
const person = (key: string, name: string, title: string) => ({
  key,
  name,
  firstName: name.split(' ')[0],
  lastName: name.split(' ').slice(1).join(' '),
  title,
  linkedinUrl: 'https://www.linkedin.com/in/' + key,
  source: 'Deepline company-to-contact',
  foundBy: ['Who owns developer tooling?'],
  evidence: { role: ['title=' + title], company: ['company_domain=loomfield.example'], identity: [] },
  observedAt: '2026-12-08T09:00:00.000Z',
  publishedAt: '2026-12-08T09:02:00.000Z',
  buyingRole: { label: 'Possible evaluator', basis: 'title', rationale: 'Read from the title.' },
  relevance: 'Works on the tooling a rep would ask about.',
  email: field('found', key + '@loomfield.example', { validated: true, source: 'person_to_email' }),
  phone: field('pending'),
});

// One post as the search that found it saved it raw (XSource, under `x.searches`): its address under the
// handle X returned it for, the passage to quote, the post's own words, and what the search model wrote
// down about whose it is.
type Row = { kind: string; url: string; date: string; passage: string; text: string; author: Record<string, unknown>; relation?: string; reading: string; link: string };
const posted = (handle: string, id: string, date: string, passage: string, text: string, author: object, over: object = {}): Row => ({
  kind: 'post',
  url: `https://x.com/${handle}/status/${id}`,
  date,
  passage,
  text,
  author: { handle, ...author },
  relation: 'employee_statement',
  reading: 'What the search model said the post shows.',
  link: 'cited',
  ...over,
});
const canon = (row: Row) => row.url.replace(/^https:\/\//, '');
// The same post as its receipt (SourceReceipt, under `signals.receipts`): X's own words for it, under the
// name X returned it with.
const received = (row: Row, name: string) => ({ url: row.url, canonical: canon(row), provider: 'X', kind: row.kind, text: row.text, author: { name }, date: row.date, at: '2026-12-08T09:01:20.000Z', runId: 'run-1' });

// The CTO's post, on a handle the company's own team page ties to him. A finding cites its opening words.
const ROWAN_CITED = 'small runner we wrote ourselves';
const ROWAN_ONLY = 'Larkspur console wears me out';
const rowanSaid = posted(
  'rowanbuilds',
  '2127805401009960001',
  '2026-12-03',
  'We moved every agent run onto a small runner we wrote ourselves',
  'We moved every agent run onto a small runner we wrote ourselves rather than the bloat of Larkspur.\n\nThe Larkspur console wears me out.',
  { name: 'Rowan Adeyemi', key: 'rowan', proof: 'https://loomfield.example/team links to it on the card for “Rowan Adeyemi”.' },
);
// A staff engineer's post, on a handle a profile lookup tied to her by the LinkedIn address the account
// holds. Nothing cites it: the account holds it as a receipt alone.
const INES_ONLY = 'retiring the Brindlewood shard map';
const inesSaid = posted('inesokafor', '2127443012288450002', '2026-12-01', 'Our flaky test quarantine finally pays for itself', 'Our flaky test quarantine finally pays for itself. Next up is retiring the Brindlewood shard map before the freeze.', { name: 'Ines Okafor', key: 'ines' });
// A post an earlier run saved as the platform lead's own words, on a handle only a provider's profile
// states for her. The raw row names her by key and by name, and nothing this server read confirms it.
const PRIYA_CITED = 'thing I would fix first';
const PRIYA_ONLY = 'Quillfeather approval bot';
const priyaSaid = posted(
  'priyaships',
  '2101190276640010003',
  '2026-11-20',
  'Review turnaround is the thing I would fix first',
  'Review turnaround is the thing I would fix first. Half of it is waiting on the Quillfeather approval bot.',
  { name: 'Priya Raman', key: 'priya', proof: 'A provider’s profile of Priya Raman states this handle: A provider.' },
  { link: 'self_reported' },
);
// A reply by somebody else, in the thread the CTO's handle was searched for, on an account this record
// holds no handle for.
const STRANGER_ONLY = 'Marrowgate cutover';
const strangerText = 'Replying since I ran the Marrowgate cutover last spring and it was rough.';
const strangerSaid = posted('threadguest', '2127805977000120004', '2026-12-03', strangerText, strangerText, { name: 'Thread Guest' }, { kind: 'reply', relation: undefined });

// A post as a finding cites it (SignalSource): the address, the day, and the passage alone.
const cites = (row: Row, author: { name: string; key: string }, supports: string) => ({ url: row.url, canonical: canon(row), publisher: 'X', date: row.date, passage: row.passage, author, relation: 'employee_statement', supports, readAt: '2026-12-08T09:03:00.000Z' });
const stamp = { recordedAt: '2026-12-08T09:04:00.000Z', confirmedAt: '2026-12-08T09:04:00.000Z', runId: 'run-1' };
const rowan = { name: 'Rowan Adeyemi', key: 'rowan' };
const priya = { name: 'Priya Raman', key: 'priya' };

// One search of a run as it is saved (XSearchRecord), with the posts it returned.
const ASKED = 'What each account wrote about its own work, with no topic given.';
const searched = (key: string, runId: string, handles: string[], sources: Row[]) => ({
  key,
  runId,
  at: '2026-12-08T09:01:00.000Z',
  query: ASKED,
  handles,
  survey: true,
  outcome: { provider: 'xAI X Search', query: ASKED, handles, window: { from: '2026-09-10', to: '2026-12-09' }, searchedAt: '2026-12-08T09:01:20.000Z', lookup: 'confirmed', leftOut: [], status: 'found', sources, notSearched: [] },
});
const held = (handle: string, name: string, evidence: object) => ({ handle, owner: 'person', person: name, evidence, verifiedAt: '2026-12-08T09:00:30.000Z', runId: 'run-1' });
const inesTied = { kind: 'lookup', person: 'ines', linkedinUrl: 'https://www.linkedin.com/in/ines', name: 'Ines Okafor', handle: 'inesokafor', match: { status: 'found', candidates: 1, anchor: 'linkedin_url', linkedin: 'match', name: 'full', flags: [] as string[] } };
const onProfile = (key: string) => ({ kind: 'profile', provider: 'A provider', person: key });

const saved: any = {
  schema: 1,
  domain: 'loomfield.example',
  createdAt: '2026-12-08T09:00:00.000Z',
  updatedAt: '2026-12-08T09:05:00.000Z',
  identity: { status: 'resolved', source: 'Deepline company-to-info', name: 'Loomfield', industry: 'Software', hq: 'Lisbon, Portugal', headcount: 240 },
  run: { id: 'run-1', kind: 'first', status: 'completed', mode: 'agent', model: 'anthropic/claude-opus-5.5', startedAt: '2026-12-08T09:00:00.000Z', updatedAt: '2026-12-08T09:05:00.000Z', finishedAt: '2026-12-08T09:05:00.000Z', steps: [] },
  history: [{ id: 'run-1', kind: 'first', status: 'completed', mode: 'agent', model: 'anthropic/claude-opus-5.5', startedAt: '2026-12-08T09:00:00.000Z', finishedAt: '2026-12-08T09:05:00.000Z' }],
  people: {
    rowan: person('rowan', 'Rowan Adeyemi', 'Chief Technology Officer'),
    ines: person('ines', 'Ines Okafor', 'Staff Engineer'),
    priya: person('priya', 'Priya Raman', 'Head of Platform'),
  },
  searches: [],
  orgChart: { status: 'available', source: 'ZoomInfo org chart', checkedAt: '2026-12-08T09:00:20.000Z', rows: [], reportingLines: [] },
  coverage: [],
  gaps: [],
  signals: {
    status: 'available',
    runId: 'run-1',
    startedAt: '2026-12-08T09:00:10.000Z',
    finishedAt: '2026-12-08T09:04:50.000Z',
    top: 'runner',
    findings: [
      { id: 'runner', title: 'Engineering moved its agent runs onto a runner it wrote itself', summary: 'The CTO says every agent run now goes through a runner the team wrote.', kind: 'Tooling', strength: 'strong', date: '2026-12-03', people: [rowan], sources: [cites(rowanSaid, rowan, 'Rowan Adeyemi says the team runs its agents on its own runner.')], ...stamp },
      // Recorded by an earlier run from the post on the candidate handle. The page withholds it whole.
      { id: 'reviews', title: 'The platform lead would fix review turnaround first', summary: 'The platform lead says review turnaround is what she would fix first.', kind: 'Workload', strength: 'moderate', date: '2026-11-20', people: [priya], sources: [cites(priyaSaid, priya, 'Priya Raman says review turnaround comes first.')], ...stamp, runId: 'run-0' },
    ],
    tools: [],
    // What X returned under the two handles that stand. The other two posts have no receipt.
    receipts: [received(rowanSaid, 'Rowan Adeyemi'), received(inesSaid, 'Ines Okafor')],
  },
  x: {
    handles: [
      held('rowanbuilds', 'Rowan Adeyemi', { kind: 'page', url: 'https://loomfield.example/team', tie: 'card', shown: 'Rowan Adeyemi → x.com/rowanbuilds' }),
      held('inesokafor', 'Ines Okafor', inesTied),
      held('priyaships', 'Priya Raman', onProfile('priya')),
    ],
    // The raw results, all four posts whole. The search over the CTO's handle also returned the reply.
    searches: [searched('0f3a9c61d2b47e85a1c0', 'run-1', ['rowanbuilds'], [rowanSaid, strangerSaid]), searched('7be214f09a6c3d5182ee', 'run-1', ['inesokafor'], [inesSaid]), searched('c41d77a03e9b2f6650a8', 'run-0', ['priyaships'], [priyaSaid])],
  },
};

// ---------------------------------------------------------------- Reading it the way the page does
type Read = { m: Model; index: SearchEntry[]; find: (typed: string) => SearchEntry[] };
const read = (account: any): Read => {
  const m = createModel(fromLive(account, NOW));
  const index = m.searchIndex();
  // The dialog orders its rows with the scopes the page gives it (AccountSearch in components/client.tsx).
  const scopes = m.searchScopes.map(([scope]) => scope);
  return { m, index, find: (typed: string) => searchOrder(index, typed, scopes) };
};
// The record with one thing about it changed.
const changed = (change: (account: any) => void) => {
  const account = structuredClone(saved);
  change(account);
  return { account, ...read(account) };
};
const receiptOf = (account: any, row: Row) => account.signals.receipts.find((receipt: any) => receipt.canonical === canon(row));
// Whether the raw result of a search still holds some words.
const keptRaw = (account: any, words: string) => account.x.searches.some((search: any) => search.outcome.sources.some((row: Row) => row.text.includes(words)));
// The index is what reaches the browser, and what the semantic search hands its model. Words that are in
// none of it are shown to nobody.
const holds = (index: SearchEntry[], words: string) => JSON.stringify(index).toLowerCase().includes(words.toLowerCase());
const nothing = (from: Read, typed: string, why: string) => {
  assert.deepEqual(from.find(typed), [], `${why}: ${typed}`);
  assert.ok(!holds(from.index, typed), `${why}: ${typed}`);
};
// The source record the page holds for a post, by the post's address.
const sourceOf = (m: Model, row: Row) => {
  const key = Object.keys(m.evidence).find((name) => m.evidence[name].path === canon(row));
  assert.ok(key, 'the account holds no source for ' + row.url);
  return key;
};

// What an address inside the account opens, as the sources it puts in front of the reader: the source it
// names, and every source of the signal or the tool it names. It has to stay in the account, and every
// record it names has to be one the account holds (`to` and `sheetHref` in lib/model.ts build them).
const ORIGIN = 'https://account.invalid';
function opened(m: Model, address: string): string[] {
  const url = new URL(address, ORIGIN);
  assert.ok(url.origin === ORIGIN && (url.pathname === m.base || url.pathname.startsWith(m.base + '/')), 'leaves the account: ' + address);
  const [section, key] = url.pathname.slice(m.base.length).split('/').filter(Boolean).map(decodeURIComponent);
  const named: [string, string][] = key ? [[section, key]] : [];
  for (const [param, set] of [['signal', 'signals'], ['person', 'people'], ['evidence', 'evidence']] as const) {
    const value = url.searchParams.get(param);
    if (value) named.push([set, value]);
  }
  for (const [set, name] of named) assert.ok(set === 'evidence' ? Object.hasOwn(m.evidence, name) : m.hasRecord(set, name), `${address} names a record the account does not hold: ${set}/${name}`);
  return named.flatMap(([set, name]): string[] => (set === 'evidence' || set === 'posts' ? [name] : set === 'signals' || set === 'intent' ? m.signals[name].evidence : set === 'tools' ? (m.toolsUsed[name]?.evidence ?? []) : []));
}
// The sources one result leads to. Enter opens `href`, and the dialog's other key opens `source`
// (components/client.tsx), which is the page a source was read from where the record holds its address.
function shown(m: Model, entry: SearchEntry): Set<string> {
  const seen = new Set<string>(entry.href ? opened(m, entry.href) : []);
  if (entry.source) {
    const page = Object.keys(m.evidence).find((key) => m.sourceUrl(key) === entry.source);
    for (const key of page ? [page] : opened(m, entry.source)) seen.add(key);
  }
  return seen;
}
// The results for some words that lead to one post, each with an address Enter can open.
const landing = (m: Model, hits: SearchEntry[], post: string) => hits.filter((hit) => typeof hit.href === 'string' && shown(m, hit).has(post));

// ---------------------------------------------------------------- The tests
test('a post is found by words its receipt holds and its citation does not, and the result opens the post at its own address', () => {
  // The words are in the receipt, and in the raw result beside it. They are not in the passage the finding
  // cites, and nowhere else on the record.
  const { signals: { receipts, ...published }, x, ...rest } = saved;
  for (const [typed, row] of [[ROWAN_ONLY, rowanSaid], [INES_ONLY, inesSaid]] as const) {
    assert.ok(receipts.some((receipt: any) => receipt.canonical === canon(row) && receipt.text.includes(typed)) && !row.passage.includes(typed), typed);
    assert.ok(!JSON.stringify([rest, published, x.handles]).includes(typed), typed);
  }
  const asSaved = structuredClone(saved);
  const { m, find } = read(saved);
  // Both handles stand: one on a page of the company's site, one on a lookup's tie. The third is a candidate.
  assert.deepEqual([m.people.rowan.handle, m.people.ines.handle, m.people.priya.handle], ['@rowanbuilds', '@inesokafor', undefined]);
  const posts = { rowan: sourceOf(m, rowanSaid), ines: sourceOf(m, inesSaid) };
  assert.deepEqual([m.evidence[posts.rowan].author, m.evidence[posts.ines].author], ['rowan', 'ines']);
  // What is published stays what it was: the citation is the passage, and a post nothing cites is on no page.
  assert.equal(m.evidence[posts.rowan].quote, rowanSaid.passage);
  assert.ok(m.posts.includes(posts.rowan) && !m.posts.includes(posts.ines));

  for (const [typed, row, post, other] of [[ROWAN_ONLY, rowanSaid, posts.rowan, posts.ines], [INES_ONLY, inesSaid, posts.ines, posts.rowan]] as const) {
    // As typed, and in any case: the dialog trims and lower-cases what is typed.
    for (const asTyped of [typed, typed.toUpperCase(), `  ${typed} `]) {
      const hits = find(asTyped);
      // Every result's addresses stay in the account and name records it holds. One of them opens where
      // the post is read, as a source or on the signal that rests on it, and its “Open source” is the
      // post itself at the address X returned it under.
      const lands = landing(m, hits, post);
      assert.ok(lands.length > 0, `no result for “${asTyped}” opens the post or the signal that cites it`);
      assert.ok(lands.some((hit) => hit.source === row.url), `no result for “${asTyped}” opens ${row.url}`);
      // One post's words find that post. They are not laid over somebody else's.
      for (const hit of hits) assert.ok(!shown(m, hit).has(other) || shown(m, hit).has(post), `“${asTyped}” found ${hit.scope}/${hit.key}, which rests on another post`);
    }
  }
  // The words the finding cites find the post as they always did.
  assert.ok(landing(m, find(ROWAN_CITED), posts.rowan).length > 0);
  // Reading changes nothing on the record.
  assert.deepEqual(saved, asSaved);
});

test('the receipt is what carries those words: once it is revoked or absent, the raw result a search kept answers for nothing', () => {
  const drop = (row: Row) => (account: any) => void (account.signals.receipts = account.signals.receipts.filter((receipt: any) => receipt.canonical !== canon(row)));
  const gone: [string, (account: any) => void][] = [
    // X later showed the post on another account, and the agent took the receipt out.
    ['revoked', drop(rowanSaid)],
    ['a record saved before receipts', (account) => void delete account.signals.receipts],
    // Another provider's result for the same address is not X's word for the post.
    ['another provider', (account) => void (receiptOf(account, rowanSaid).provider = 'Crustdata, through Deepline')],
  ];
  for (const [why, change] of gone) {
    const after = changed(change);
    assert.ok(keptRaw(after.account, ROWAN_ONLY), why);
    nothing(after, ROWAN_ONLY, why);
    // The finding and its citation are as they were.
    assert.ok(landing(after.m, after.find(ROWAN_CITED), sourceOf(after.m, rowanSaid)).length > 0, why);
  }
  // A revoked receipt takes its own post with it and no other. One nothing cites is then held nowhere.
  const revoked = changed(drop(rowanSaid));
  assert.ok(landing(revoked.m, revoked.find(INES_ONLY), sourceOf(revoked.m, inesSaid)).length > 0);
  const uncited = changed(drop(inesSaid));
  assert.ok(keptRaw(uncited.account, INES_ONLY));
  nothing(uncited, INES_ONLY, 'revoked, uncited');
});

test('a raw row makes a post nobody’s: an unrelated handle and a self-reported author stay unfound, with a receipt or without', () => {
  const asSaved = structuredClone(saved);
  const asIs = read(saved);
  // Both are whole in the raw results, and the row for one names the platform lead by key and by name.
  assert.ok(keptRaw(saved, STRANGER_ONLY) && keptRaw(saved, PRIYA_ONLY) && !priyaSaid.passage.includes(PRIYA_ONLY));
  // The finding recorded from the candidate handle is withheld, with the words it cited.
  assert.equal(asIs.m.hasRecord('signals', 'reviews'), false);
  for (const typed of [STRANGER_ONLY, 'threadguest', PRIYA_ONLY, PRIYA_CITED, 'priyaships']) nothing(asIs, typed, 'raw row only');

  // A receipt does not make them anybody's either. One is on a handle the record holds as a candidate.
  // The other is on an account it holds no handle for, whatever name the receipt was saved under.
  const receipted = changed((account) => void account.signals.receipts.push(received(priyaSaid, 'Priya Raman'), received(strangerSaid, 'Rowan Adeyemi')));
  for (const typed of [STRANGER_ONLY, 'threadguest', PRIYA_ONLY, PRIYA_CITED, 'priyaships']) nothing(receipted, typed, 'receipt on a handle that does not stand');

  // The posts found above go the same way from the moment their handle stops standing: held on a
  // provider's profile alone, or on a lookup a later answer withdrew. The other person's post is found
  // as before.
  const lapsed: [string, (account: any) => void, string, Row][] = [
    [ROWAN_ONLY, (account) => void (account.x.handles[0].evidence = onProfile('rowan')), INES_ONLY, inesSaid],
    [INES_ONLY, (account) => void (account.x.handles[1].evidence = { ...inesTied, withdrawn: { at: '2026-12-09T08:00:00.000Z', runId: 'run-2', why: 'answer_changed' } }), ROWAN_ONLY, rowanSaid],
  ];
  for (const [typed, change, still, row] of lapsed) {
    const after = changed(change);
    nothing(after, typed, 'handle no longer stands');
    assert.ok(landing(after.m, after.find(still), sourceOf(after.m, row)).length > 0, still);
  }
  // The words the withheld finding cited go with it.
  nothing(changed(lapsed[0][1]), ROWAN_CITED, 'handle no longer stands');

  // A receipt under a standing handle that X returned under another name, or under none, is not that
  // person's. The citation is found as before.
  const misnamed = changed((account) => void (receiptOf(account, rowanSaid).author = { name: 'Thread Guest' }));
  nothing(misnamed, ROWAN_ONLY, 'returned under another name');
  assert.ok(landing(misnamed.m, misnamed.find(ROWAN_CITED), sourceOf(misnamed.m, rowanSaid)).length > 0);
  nothing(changed((account) => void delete receiptOf(account, inesSaid).author), INES_ONLY, 'returned under no name');
  // Nothing was deleted or rewritten for any of it.
  assert.deepEqual(saved, asSaved);
});

// Kept apart from the rest: by a reading of xPosts as it stands, this one is not held. The handle is
// read from `canonical` alone and `url` is only checked to be https. The agent writes both from one
// address (saveReceipts), so only a record changed some other way carries the two apart.
test('a receipt whose address is on another account than its canonical names lends its words to nobody', () => {
  // The canonical names a handle that stands and the name is its holder's. The address, and the words,
  // are the stranger's reply. Tried on a post a finding cites and on one nothing cites.
  for (const row of [rowanSaid, inesSaid]) {
    const after = changed((account) => void Object.assign(receiptOf(account, row), { url: strangerSaid.url, text: strangerText, kind: 'reply' }));
    for (const typed of [STRANGER_ONLY, 'threadguest']) nothing(after, typed, 'address on another account, canonical ' + canon(row));
  }
});
