// Fixture and view-model checks. Run with `npm test` (Node 24 strips the types).
// Link, redirect and not-found behaviour of the running app is covered by scripts/smoke.mjs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { found, legacyPath, movedSignals, sample, section, sheetStack } from './model.ts';
import { OUTREACH_MOST, deckPlace, deckStart, deckStep } from './outreach-deck.ts';
import { SNIPPET, searchOrder, searchRank, shownDetail, snippet } from './search.ts';
import { logoUrl, toolDomain, toolMark as markFor } from './tool-logos.ts';

// These checks read the sample account's model.
const {
  account,
  age,
  buyingGroup,
  categories,
  contactCount,
  contactFields,
  contactGaps,
  coveredCategories,
  draftBasis,
  draftChannel,
  draftHref,
  draftOrigin,
  draftParts,
  draftText,
  evidence,
  fallsDue,
  filters,
  hasRecord,
  heldPosts,
  intentKeys,
  matchPeople,
  orgKeys,
  orgLoose,
  orgPlaced,
  orgSource,
  otherKeys,
  pendingLookups,
  people,
  personSignals,
  postHome,
  postSheetHref,
  posts,
  relatedPosts,
  relatedSignals,
  runs,
  searchIndex,
  searchScopes,
  sheetHref,
  signalKeys,
  signalWhen,
  signals,
  sourceName,
  to,
  toolResults,
  toolsUsed,
  topKey,
  unverifiedTools,
  vendors,
  workContact,
  workflows,
} = sample;

const legacy = (query: string, chart = false) => legacyPath(new URLSearchParams(query), chart);

test('every fixture reference resolves and sources keep dates, excerpts and paths', () => {
  for (const record of [...Object.values(signals), ...Object.values(people), ...Object.values(workflows), ...Object.values(toolsUsed), ...Object.values(runs)]) {
    for (const key of record.evidence) {
      assert.ok(evidence[key]?.date && evidence[key]?.quote && evidence[key]?.path, 'source ' + key);
    }
  }
  for (const p of Object.values(people)) {
    assert.ok(workflows[p.workflow] && p.draft && p.subject && p.short && p.email && p.phone, p.name);
    assert.ok(p.profiles.every((key: string) => evidence[key]), p.name);
  }
  for (const w of Object.values(workflows)) {
    assert.ok(!w.owner || people[w.owner], w.name);
    assert.ok(w.tools.every((key: string) => toolsUsed[key]), w.name);
  }
  for (const key of heldPosts) assert.ok(people[evidence[key]?.author], key);
  // A signal names its owner and its workflow, and brings the outreach a draft opened from it carries.
  for (const s of Object.values(signals)) {
    assert.ok(people[s.person] && workflows[s.workflow], s.title);
    assert.ok(s.subject && s.draft && s.question, s.title);
  }
  for (const run of Object.values(runs)) {
    for (const [name, key] of run.outputs) assert.ok(hasRecord(section(name), key), `${run.name} -> ${name}/${key}`);
  }
  for (const [key] of account.summary.tools) assert.ok(toolsUsed[key], key);
  for (const tool of Object.values(movedSignals)) assert.ok(toolsUsed[tool as string]);
});

test('bookmarks from the first preview map to the new routes', () => {
  assert.equal(legacy(''), '/halden-freight');
  assert.equal(legacy('account=halden-freight'), '/halden-freight');
  assert.equal(legacy('account=halden-freight&tab=intent&id=staffing'), '/halden-freight/intent/staffing');
  assert.equal(legacy('account=halden-freight&tab=footprint'), '/halden-freight/tools');
  assert.equal(legacy('account=halden-freight&tab=footprint&id=factory&evidence=build'), '/halden-freight/tools/factory?evidence=build');
  assert.equal(legacy('account=halden-freight&tab=footprint&q=OpenRouter&id=gateway'), '/halden-freight/tools/gateway?q=OpenRouter');
  assert.equal(legacy('account=halden-freight&tab=footprint&id=comparisons'), '/halden-freight/tools/comparisons');
  assert.equal(legacy('account=halden-freight&tab=people&filter=missing'), '/halden-freight/people?filter=missing');
  assert.equal(legacy('account=halden-freight&tab=people&id=marcus&draft=email'), '/halden-freight/people/marcus?draft=email');
  assert.equal(legacy('account=halden-freight&tab=posts&id=factory'), '/halden-freight/posts/factory');
  assert.equal(legacy('account=halden-freight&tab=activity&id=replay'), '/halden-freight/activity/replay');
  assert.equal(legacy('account=halden-freight&id=marcus', true), '/halden-freight/org/marcus');
  assert.equal(legacy('account=halden-freight', true), '/halden-freight/org');
  // Tool observations that used to be signals open the tool.
  for (const [signal, tool] of Object.entries(movedSignals)) {
    assert.equal(legacy('account=halden-freight&tab=intent&id=' + signal), '/halden-freight/tools/' + tool);
  }
  // Unknown accounts and sections stay unknown, so the app answers with its not-found page.
  assert.equal(legacy('account=other'), '/other');
  assert.equal(legacy('account=halden-freight&tab=nope'), '/halden-freight/nope');
  assert.equal(to('people', 'marcus', { draft: 'email', q: '' }), '/halden-freight/people/marcus?draft=email');
});

test('Intent leads with the strongest signal and lists five others, latest date first', () => {
  assert.equal(topKey(), 'staffing');
  assert.equal(signalKeys().length, 6);
  assert.deepEqual(otherKeys(), ['deadline', 'backlog', 'hiring', 'backfill', 'cto']);
  assert.deepEqual(intentKeys().slice(0, 5), ['staffing', 'deadline', 'backlog', 'hiring', 'backfill']);
  assert.deepEqual(relatedSignals('staffing'), ['deadline', 'hiring', 'backfill']);
  for (const key of signalKeys()) assert.ok(sourceName(signals[key].evidence[0]));
});

test('“Open source” on a snapshot opens its own record, and a Source row names X once', () => {
  const { sourceHandle, sourceKind, sourceOpen, sourceUrl, sourceWhere } = sample;
  // Every source of the sample is a saved snapshot with no page behind it. None is given an address made
  // from its path, so the button leads to the source's own record, as it always did.
  for (const key of Object.keys(evidence)) assert.equal(sourceUrl(key), undefined, key);
  const first = signals[topKey()].evidence[0];
  const record = sheetHref({ signal: topKey(), evidence: first });
  assert.deepEqual(sourceOpen(first, record), { href: record, external: false });
  // X's mark is its name, so the row is the mark and the account, and what else the source is called.
  assert.deepEqual([sourceWhere('dates'), sourceWhere('x-marcus'), sourceHandle('review')], [{ icon: true, text: '@priyaraman' }, { icon: true, text: 'Profile · @marcusoye' }, '@tomasarrieta']);
  // No row draws X's mark and then writes X beside it.
  for (const key of Object.keys(evidence)) assert.ok(!(sourceKind(key) === 'x' && sourceWhere(key).icon && /^X\b/.test(sourceWhere(key).text)), key);
  // Every other source reads as it did: its mark and its name.
  assert.deepEqual([sourceWhere('blog'), sourceWhere('metric'), sourceWhere('queue'), sourceHandle('metric')], [{ icon: true, text: 'Engineering blog' }, { icon: true, text: 'LinkedIn' }, { icon: true, text: 'GitHub' }, undefined]);
});

test('ages count back from the snapshot, never from the clock', () => {
  assert.equal(account.snapshot, '3 Dec 2026');
  assert.equal(age('27 Nov 2026'), '6 days');
  assert.equal(age('12 Nov 2026'), '3 weeks');
  assert.equal(age('15 Oct 2026'), '7 weeks');
  assert.equal(age('15 Dec 2026'), 'in 12 days');
  assert.equal(age('3 Dec 2026'), '3 Dec');
  assert.equal(age('Aug 2026'), '4 months');
});

test('Agentic tools groups findings by category and keeps unknowns', () => {
  const { cards, loose, vendorMatches } = toolResults('');
  assert.deepEqual(cards.map((card) => card.name), categories.map((c) => c.name));
  assert.equal(coveredCategories(), 3);
  assert.deepEqual(cards[0].findings.map((tool) => tool.key), ['devin', 'factory']);
  assert.deepEqual(cards[0].checkedVendors, ['capy']);
  assert.deepEqual(cards[3].labels, ['Unknown']);
  assert.equal(cards[3].findings.length, 0);
  assert.deepEqual(loose.map((tool) => tool.key), ['gateway']);
  assert.equal(vendorMatches.length, 0);
  assert.deepEqual(toolResults('OpenRouter').loose.map((tool) => tool.key), ['gateway']);
  // The sample saw each of its tools once. Each is a tile for its one record, which says what that record
  // says and counts nothing, and every record is on the page under its own key.
  const listed = [...cards.flatMap((card) => card.findings), ...loose];
  assert.deepEqual(listed.map((tool) => tool.key).sort(), Object.keys(toolsUsed).sort());
  for (const tool of listed) {
    assert.deepEqual([tool.records, tool.name, tool.signal, tool.where, tool.category], [[tool.key], toolsUsed[tool.key].name, toolsUsed[tool.key].signal, undefined, toolsUsed[tool.key].category], tool.key);
    assert.deepEqual(sample.toolObservations(tool.key), [tool.key]);
  }
  // Searching by a team, a status or a category finds the tool seen there, in the card it is always in.
  assert.deepEqual(toolResults('carrier app').cards.map((card) => [card.name, card.findings.map((tool) => tool.key)]), [['Cloud agent', ['devin']]]);
  assert.deepEqual(toolResults('in evaluation').cards.map((card) => [card.name, card.findings.map((tool) => tool.key)]), [['Cloud agent', ['factory']]]);
  assert.deepEqual(toolResults('code review').cards.map((card) => [card.name, card.findings.map((tool) => tool.key)]), [['Code review', ['rabbit', 'greptile']]]);
  assert.equal(toolResults('cApY').vendorMatches[0][0], 'capy');
  const none = toolResults('absent');
  assert.equal(none.cards.length + none.loose.length + none.vendorMatches.length, 0);
  // Vendors are product knowledge. None of them is an account tool.
  assert.equal(Object.keys(vendors).length, 7);
  for (const key of Object.keys(vendors)) assert.ok(!Object.hasOwn(toolsUsed, key));
});

test('a tool is drawn with its product’s logo, and with its letter when the product is not known', () => {
  const domains = (names: string[]) => names.map((name) => toolDomain(name));
  // The name a source gives a tool is read as a product.
  assert.deepEqual(domains(['Devin', 'Claude Code', 'Factory Droid', 'CodeRabbit', 'Greptile', 'OpenRouter']), ['devin.ai', 'claude.com', 'factory.com', 'coderabbit.ai', 'greptile.com', 'openrouter.ai']);
  assert.deepEqual(domains(['OpenAI Codex Cloud', 'GitHub Copilot cloud agent', 'AWS Kiro', 'Amp Orbs', 'Cursor Bugbot', 'Grok Build']), ['openai.com', 'github.com', 'kiro.dev', 'ampcode.com', 'cursor.com', 'grok.com']);
  assert.deepEqual(domains(['Microsoft 365 Copilot', 'Copilot Studio', 'GitHub Copilot']), ['microsoft.com', 'microsoft.com', 'github.com']);
  // The product named first wins. A company stands in only where the name is no product.
  assert.deepEqual(domains(['Cursor with Claude models', 'Amazon Q Developer', 'GitLab Duo']), ['cursor.com', 'amazon.com', 'gitlab.com']);
  // A product whose name is an ordinary word counts only as the first word, and never inside another word.
  // A name that is no product has no domain: it is never given somebody else's logo.
  assert.deepEqual(domains(['Software factory', 'Warp Factories', 'Sourcegraph Amp', 'Android build agent', 'Internal agent']), [undefined, 'warp.dev', 'sourcegraph.com', undefined, undefined]);
  // The vendor a record states is read only when the name says nothing.
  assert.deepEqual([toolDomain('Cloud agent trial', 'Anthropic'), toolDomain('Editor agent', 'A vendor'), toolDomain('Devin', 'Anthropic')], ['anthropic.com', undefined, 'devin.ai']);

  const client = process.env.NEXT_PUBLIC_LOGO_CLIENT_ID;
  try {
    // With no client id for the logo service nothing has a logo. Every mark is the first letter of the name.
    delete process.env.NEXT_PUBLIC_LOGO_CLIENT_ID;
    assert.equal(logoUrl('devin.ai'), undefined);
    assert.deepEqual(Object.keys(toolsUsed).map((k) => sample.toolMark(k)), ['F', 'C', 'C', 'D', 'O', 'G'].map((letter) => ({ letter })));
    assert.deepEqual([markFor('  (beta) Éclair'), markFor('--')], [{ letter: 'B' }, { letter: '?' }]);
    // With one, a known product has its logo by domain, and keeps its letter for when the image does not load.
    process.env.NEXT_PUBLIC_LOGO_CLIENT_ID = 'client';
    const devin = sample.toolMark('devin');
    const logo = new URL(devin.logo!);
    assert.deepEqual([devin.letter, logo.origin, logo.searchParams.get('domain'), logo.searchParams.get('publicClientId'), logo.searchParams.get('type')], ['D', 'https://logos.context.dev', 'devin.ai', 'client', 'icon']);
    // Every tool and vendor of the sample is a product the app knows.
    for (const key of Object.keys(toolsUsed)) assert.ok(sample.toolMark(key).logo, key);
    for (const key of Object.keys(vendors)) assert.ok(sample.vendorMark(key).logo, key);
    // A tool that is no known product still has only its letter.
    assert.deepEqual(markFor('Internal agent'), { letter: 'I' });
  } finally {
    if (client === undefined) delete process.env.NEXT_PUBLIC_LOGO_CLIENT_ID;
    else process.env.NEXT_PUBLIC_LOGO_CLIENT_ID = client;
  }
  // The overview shows each confirmed tool once. The sample records each of its tools at one team, so its
  // tiles are its confirmed tools, and none has to name a team to be told from another.
  assert.deepEqual(sample.overviewTools().map((tool) => tool.key), ['devin', 'factory', 'claude', 'rabbit', 'greptile']);
  assert.ok(sample.overviewTools().every((tool) => tool.records.length === 1 && tool.where === undefined));
  assert.deepEqual(Object.keys(toolsUsed).map((k) => sample.toolPlace(k)).filter(Boolean), []);
});

test('Hone Engines is drawn with Hone’s logo, by the name its source gives it or by its vendor', () => {
  // The record an account holds: the product's name with the account's own label after it, and the vendor.
  assert.equal(toolDomain('Hone Engines (AutoMOGS)', 'Hone'), 'hone.com');
  assert.equal(toolDomain('Hone Engines (AutoMOGS)'), 'hone.com');
  // A name that says nothing of Hone has the logo of the vendor its record states.
  assert.deepEqual([toolDomain('AutoMOGS', 'Hone'), toolDomain('AutoMOGS', 'Hone, Inc.'), toolDomain('AutoMOGS')], ['hone.com', 'hone.com', undefined]);
  // "Hone" is an ordinary word. It counts only as the first word, and never inside another word.
  assert.deepEqual(
    ['Agents that hone prompts', 'Honeycomb agent', 'Phone agent', 'Internal engines'].map((name) => toolDomain(name)),
    [undefined, undefined, undefined, undefined],
  );
  assert.deepEqual([toolDomain('Editor agent', 'Honeywell'), toolDomain('Editor agent', 'Stone & Hone')], [undefined, undefined]);
  // A product named in the tool's name still comes before the vendor.
  assert.equal(toolDomain('Devin', 'Hone'), 'devin.ai');

  const client = process.env.NEXT_PUBLIC_LOGO_CLIENT_ID;
  try {
    process.env.NEXT_PUBLIC_LOGO_CLIENT_ID = 'client';
    const mark = markFor('Hone Engines (AutoMOGS)', 'Hone');
    assert.deepEqual([mark.letter, new URL(mark.logo!).searchParams.get('domain')], ['H', 'hone.com']);
    assert.deepEqual(markFor('Honeycomb agent'), { letter: 'H' });
  } finally {
    if (client === undefined) delete process.env.NEXT_PUBLIC_LOGO_CLIENT_ID;
    else process.env.NEXT_PUBLIC_LOGO_CLIENT_ID = client;
  }
});

test('people filters count from the fixture and combine with search', () => {
  assert.equal(matchPeople('', '').length, 8);
  assert.deepEqual(matchPeople('', 'buying'), buyingGroup);
  assert.deepEqual(matchPeople('', 'missing'), ['priya', 'tomas', 'lena']);
  assert.deepEqual(matchPeople('security', ''), ['ingrid']);
  // A search stays applied when a filter is chosen.
  assert.deepEqual(matchPeople('security', 'buying'), ['ingrid']);
  assert.deepEqual(matchPeople('security', 'missing'), []);
  assert.equal(matchPeople('nobody', '').length, 0);
  // The people a signal or a tool quotes from X. Posts themselves have no filter, since they have no list.
  assert.deepEqual(matchPeople('', 'x'), ['priya', 'tomas']);
  assert.deepEqual(Object.keys(filters), ['people', 'org']);
  assert.equal(contactFields().filter(found).length, 4);
  assert.equal(contactFields().length, 10);
});

test('contact progress opens the buying group still short a work email or phone, and every count is of work fields', () => {
  // Marcus has both. Dana and Ingrid lack a phone, one pending and one not found. Priya and Tomás lack both.
  assert.deepEqual(contactGaps(), ['dana', 'priya', 'tomas', 'ingrid']);
  assert.deepEqual(matchPeople('', 'gaps'), contactGaps());
  assert.deepEqual([people.dana.phone, people.ingrid.phone], ['Pending lookup', 'Not found']);
  // Lena lacks both but is outside the buying group, so the progress does not lead to her.
  assert.ok(!matchPeople('', 'gaps').includes('lena'));
  assert.equal(to('people', null, { filter: 'gaps' }), '/halden-freight/people?filter=gaps');
  // A profile counts the two work fields the progress counts, so the profiles add up to it.
  assert.equal(contactCount('marcus'), '2 of 2 work fields');
  assert.equal(contactCount('dana'), '1 of 2 work fields');
  assert.equal(contactCount('priya'), '0 of 2 work fields');
  assert.equal(
    buyingGroup.reduce((n, k) => n + workContact(k).filter(found).length, 0),
    contactFields().filter(found).length,
  );
});

test('only a deadline is labelled due, and other signals keep their plain dates', () => {
  assert.deepEqual(signalKeys().filter(fallsDue), ['deadline']);
  assert.equal(signalWhen('deadline'), 'Due 15 Dec');
  assert.equal(signalWhen('staffing'), '21 Nov');
  assert.equal(signalWhen('backlog'), '3 Dec');
  assert.equal(signalWhen('cto'), 'Aug');
});

test('a post is read on the signal or the tool that rests on it, and one nothing rests on is on no list', () => {
  // The sample holds nine posts in their authors' own words. Eight are a source of a signal or of a tool.
  assert.deepEqual(heldPosts, ['factory', 'dates', 'workspace', 'claude', 'blog', 'review', 'metric', 'interview', 'staffing']);
  assert.deepEqual(posts, ['factory', 'dates', 'workspace', 'claude', 'blog', 'review', 'interview', 'staffing']);
  // Each is read where it is cited: on the first signal that rests on it, in the tab's order, and failing
  // that on the tool. So every post a page shows has exactly one place, and that place cites it.
  assert.deepEqual(
    posts.map((key) => [key, postHome(key)!.section, postHome(key)!.key]),
    [['factory', 'tools', 'factory'], ['dates', 'signals', 'deadline'], ['workspace', 'tools', 'devin'], ['claude', 'tools', 'claude'], ['blog', 'signals', 'staffing'], ['review', 'signals', 'backlog'], ['interview', 'signals', 'cto'], ['staffing', 'signals', 'staffing']],
  );
  for (const key of posts) {
    const home = postHome(key)!;
    const record = home.section === 'signals' ? signals[home.key] : toolsUsed[home.key];
    assert.ok(record.evidence.includes(key) || record.feedbackPost === key, key);
  }
  // Dana's post about her pilot metric supports no signal and no tool. Having been collected does not make
  // it a signal: no signal is added for it, it has no place, and it is not among the posts a page shows.
  assert.deepEqual([posts.includes('metric'), postHome('metric'), signalKeys().length, signalKeys().some((key) => signals[key].evidence.includes('metric'))], [false, undefined, 6, false]);
  // It is still a source the account holds, in her own words, so an address that named it has a record.
  assert.deepEqual([hasRecord('posts', 'metric'), evidence.metric.author, hasRecord('posts', 'queue'), hasRecord('posts', 'build')], [true, 'dana', false, false]);
  // A person's record lists their signals: the ones about them and the ones that rest on what they wrote.
  // That is where their posts are read. Priya owns one signal and her post on X supports another.
  assert.deepEqual(personSignals('priya'), ['deadline', 'cto']);
  assert.deepEqual(personSignals('marcus'), ['staffing', 'deadline', 'hiring', 'backfill']);
  assert.deepEqual(personSignals('tomas'), ['backlog']);
  assert.deepEqual([personSignals('dana'), personSignals('wen'), personSignals('lena')], [[], [], []]);
  for (const k of Object.keys(people)) assert.ok(personSignals(k).every((key) => intentKeys().includes(key)), k);
});

test('a signal that rests on a post on X is found in the one list, and the list is narrowed by source and by type', () => {
  const { feedFilter, feedKeep, feedKeys, feedOptions, signalAlso, signalLead, signalSources, sourceKind } = sample;
  // Where each signal's sources were published, once each, in the order it cites them. One signal is one
  // entry whatever it rests on, and it is listed under every place one of its sources was published.
  assert.deepEqual(
    intentKeys().map((key) => [key, signalSources(key)]),
    [['staffing', ['company', 'linkedin']], ['deadline', ['company', 'x']], ['backlog', ['github', 'x']], ['hiring', ['company', 'linkedin']], ['backfill', ['linkedin']], ['cto', ['press', 'company']]],
  );
  // The whole list is the tab's own, in its order. Narrowing changes neither what is held nor the order.
  assert.deepEqual(feedKeys(), intentKeys());
  assert.deepEqual(feedKeys({}), intentKeys());
  assert.deepEqual(feedKeys({ source: 'x' }), ['deadline', 'backlog']);
  assert.deepEqual(feedKeys({ source: 'linkedin' }), ['staffing', 'hiring', 'backfill']);
  assert.deepEqual(feedKeys({ type: 'hiring' }), ['hiring', 'backfill']);
  assert.deepEqual(feedKeys({ source: 'linkedin', type: 'hiring' }), ['hiring', 'backfill']);
  assert.deepEqual(feedKeys({ source: 'company', type: 'public-ask' }), ['staffing']);
  assert.deepEqual(feedKeys({ source: 'x', type: 'hiring' }), []);
  // Every post on X a signal rests on is found under posts on X, on that signal, and nothing else is: a
  // post only a tool rests on, and one nothing rests on, are not signals for being on X.
  const onX = Object.keys(evidence).filter((key) => sourceKind(key) === 'x' && signalKeys().some((signal) => signals[signal].evidence.includes(key)));
  assert.deepEqual(onX, ['dates', 'review']);
  for (const key of onX) assert.ok(feedKeys({ source: 'x' }).some((signal) => signals[signal].evidence.includes(key)), key);
  for (const signal of feedKeys({ source: 'x' })) assert.ok(signals[signal].evidence.some((key: string) => sourceKind(key) === 'x'), signal);
  assert.ok(sourceKind('claude') === 'x' && !feedKeys({ source: 'x' }).some((signal) => signals[signal].evidence.includes('claude')));

  // The choices offered: every place and every type the account holds a signal for, a post on X leading,
  // each with how many signals it lists as the other choice stands.
  assert.deepEqual(feedOptions(), {
    sources: [
      { key: 'x', label: 'Posts on X', count: 2 },
      { key: 'linkedin', label: 'LinkedIn', count: 3 },
      { key: 'github', label: 'GitHub', count: 1 },
      { key: 'company', label: 'Company pages', count: 4 },
      { key: 'press', label: 'Press', count: 1 },
    ],
    types: [
      { key: 'public-ask', label: 'Public ask', count: 1 },
      { key: 'deadline', label: 'Deadline', count: 1 },
      { key: 'workload', label: 'Workload', count: 1 },
      { key: 'hiring', label: 'Hiring', count: 2 },
      { key: 'leadership', label: 'Leadership', count: 1 },
    ],
    all: { sources: 6, types: 6 },
  });
  const narrowed = feedOptions({ source: 'x' });
  assert.deepEqual(narrowed.sources.map((option) => option.count), [2, 3, 1, 4, 1]);
  assert.deepEqual(narrowed.types.map((option) => [option.key, option.count]), [['public-ask', 0], ['deadline', 1], ['workload', 1], ['hiring', 0], ['leadership', 0]]);
  assert.deepEqual(narrowed.all, { sources: 6, types: 2 });
  assert.deepEqual(feedOptions({ type: 'hiring' }).sources.map((option) => [option.key, option.count]), [['x', 0], ['linkedin', 2], ['github', 0], ['company', 1], ['press', 0]]);
  // The counts are the lists: no choice says a number its list does not have.
  for (const option of feedOptions().sources) assert.equal(feedKeys({ source: option.key }).length, option.count, option.key);
  for (const option of feedOptions().types) assert.equal(feedKeys({ type: option.key }).length, option.count, option.key);

  // The address carries the narrowing, and only a value the account holds a signal for narrows anything.
  assert.deepEqual(feedFilter({ source: 'x', type: 'deadline' }), { source: 'x', type: 'deadline' });
  assert.deepEqual([feedFilter({ source: 'x', type: 'nope' }), feedFilter({ source: 'mastodon' }), feedFilter({ source: 'talk' }), feedFilter({ source: '', type: null }), feedFilter()], [{ source: 'x' }, {}, {}, {}, {}]);
  assert.equal(to('signals', null, feedKeep({ source: 'x' })), '/halden-freight/signals?source=x');
  assert.equal(to('signals', 'deadline', feedKeep({ source: 'x', type: 'deadline' })), '/halden-freight/signals/deadline?source=x&type=deadline');
  assert.equal(to('signals', 'deadline', feedKeep()), '/halden-freight/signals/deadline');
  // There is still no list of posts to go to: the old addresses land on Signals, as they did.
  assert.equal(to('posts'), '/halden-freight/signals');

  // A row leads with the signal's first source, the one its excerpt quotes. In a list narrowed to one
  // place it leads with the first source from there, so the row names the post that was asked for. Every
  // other place the signal rests on is marked on the row by its first source there.
  assert.deepEqual([signalLead('deadline'), signalLead('deadline', 'x'), signalLead('backlog', 'x'), signalLead('backlog', 'github'), signalLead('staffing', 'x')], ['blog', 'dates', 'review', 'queue', 'blog']);
  assert.deepEqual([signalAlso('deadline'), signalAlso('deadline', 'x'), signalAlso('backlog'), signalAlso('backlog', 'x'), signalAlso('backfill')], [['dates'], ['blog'], ['review'], ['queue'], []]);
  for (const key of signalKeys()) {
    const shown = [signalLead(key), ...signalAlso(key)];
    // The lead and the marks are the signal's own sources, one for each place it rests on.
    assert.ok(shown.every((source) => signals[key].evidence.includes(source)), key);
    assert.deepEqual(shown.map((source) => sourceKind(source)), signalSources(key), key);
  }
});

test('a signal that rests on a post on X says so in its row, with who wrote it and the post’s own words', () => {
  const { signalPost, sourceKind } = sample;
  // Two of the six rest on a post on X. Each stays the one signal it was, with its own type.
  assert.deepEqual(
    intentKeys().map((key) => [key, signals[key].kind, signalPost(key)?.label, signalPost(key)?.by, signalPost(key)?.key]),
    [
      ['staffing', 'Public ask', undefined, undefined, undefined],
      ['deadline', 'Deadline', 'X post', 'Priya Raman', 'dates'],
      ['backlog', 'Workload', 'X post', 'Tomás Arrieta', 'review'],
      ['hiring', 'Hiring', undefined, undefined, undefined],
      ['backfill', 'Hiring', undefined, undefined, undefined],
      ['cto', 'Leadership', undefined, undefined, undefined],
    ],
  );
  for (const key of signalKeys()) {
    const post = signalPost(key);
    // The line is there exactly when the signal rests on a post on X, and it is one of the signal's own sources.
    assert.equal(Boolean(post), signals[key].evidence.some((source: string) => sourceKind(source) === 'x'), key);
    if (!post) continue;
    assert.ok(signals[key].evidence.includes(post.key) && post.count === signals[key].evidence.filter((source: string) => sourceKind(source) === 'x').length, key);
    // The words are the post's own, from its start, and never the signal's reading of it.
    const words = post.excerpt!.replace(/…$/, '');
    assert.ok(words.length > 0 && evidence[post.key].quote.startsWith(words), key);
  }
  assert.equal(signalPost('backlog')!.excerpt, 'Reviewing my 38th dependency upgrade this month. They all look the same.');
});

test('a draft asked for from a signal is to the person that signal’s row names', () => {
  const { signalChoices, signalRecipient } = sample;
  // Every signal of the sample is about someone on the account, and its draft is to them. Nobody else is offered.
  assert.deepEqual(intentKeys().map((key) => [key, signalRecipient(key)]), [['staffing', 'marcus'], ['deadline', 'marcus'], ['backlog', 'tomas'], ['hiring', 'marcus'], ['backfill', 'marcus'], ['cto', 'priya']]);
  for (const key of signalKeys()) assert.deepEqual(signalChoices(key), [], key);
  for (const key of signalKeys()) {
    const who = signalRecipient(key)!;
    assert.equal(who, signals[key].person, key);
    // The copy is the signal's own: its subject and opening, and its sources, never the person's general draft.
    const basis = draftBasis(who, { signal: key });
    assert.deepEqual([basis.signal, basis.subject, basis.opening, basis.evidence], [key, signals[key].subject, signals[key].draft, signals[key].evidence], key);
    assert.notEqual(basis.opening, people[who].draft, key);
    assert.ok(draftText(who, 'email', { signal: key }).includes(signals[key].draft), key);
  }
  // Two signals to the same person are two drafts.
  assert.notEqual(draftText('marcus', 'email', { signal: 'staffing' }), draftText('marcus', 'email', { signal: 'hiring' }));
});

test('the org chart orders people top-down and keeps the unplaced apart', () => {
  assert.deepEqual(orgPlaced(), ['priya', 'marcus', 'tomas', 'dana', 'wen', 'ingrid']);
  assert.deepEqual(orgLoose(), ['jude', 'lena']);
  assert.deepEqual(orgKeys(), [...orgPlaced(), ...orgLoose()]);
  assert.equal(orgKeys().length, Object.keys(people).length);
  assert.deepEqual(orgKeys('buying'), ['priya', 'marcus', 'tomas', 'dana', 'ingrid']);
  assert.ok(evidence[orgSource].quote.includes('report to the CTO'));
});

test('pending lookups list each person once with the fields still to settle, and none of them is running', () => {
  assert.deepEqual(pendingLookups(), [
    ['dana', ['Phone']],
    ['priya', ['Email', 'Phone']],
    ['tomas', ['Email', 'Phone']],
  ]);
  const everyField = Object.values(people).flatMap((p) => [p.email, p.phone]);
  assert.equal(pendingLookups().flatMap(([, fields]) => fields).length, everyField.filter((v) => v === 'Pending lookup').length);
  // The sample is a saved snapshot. Its lookups are waiting, so nothing is drawn as work in progress until
  // its local replay plays, and the contact meter is a still count.
  assert.deepEqual([sample.activeLookups(), sample.contactBusy()], [[], false]);
  assert.ok(!found('Looking up') && !found('Pending lookup'));
});

test('drafts are built from the fixture and never invent an address', () => {
  assert.deepEqual(draftParts('marcus', 'email').slice(0, 1), ['Hi Marcus,']);
  assert.equal(draftParts('marcus', 'email').at(-1), 'Kai');
  assert.equal(draftParts('marcus', 'linkedin').length, 1);
  assert.match(draftText('marcus', 'email'), /^Subject: Retiring Dispatch v1\n\nHi Marcus,/);
  assert.doesNotMatch(draftText('marcus', 'linkedin'), /Subject:/);
  assert.ok(!found(people.priya.email) && !found(people.tomas.email));
});

test('a draft opened from a signal or a post carries it into the copy and its sources', () => {
  // Marcus owns several signals. Each one drafts differently, and differently from his general draft.
  const marcus = ['staffing', 'hiring', 'deadline'].map((signal) => draftText('marcus', 'email', { signal }));
  assert.equal(new Set([...marcus, draftText('marcus', 'email')]).size, 4);
  assert.match(marcus[0], /^Subject: Staffing the Dispatch v1 migration\n\nHi Marcus,\n\nYour post on retiring Dispatch v1 asked how others have staffed/);
  assert.match(marcus[1], /^Subject: Engineering openings and the Dispatch migration\n\n[\s\S]*41 engineering openings on September 1 and 9 on November 30/);
  assert.match(marcus[2], /^Subject: Dispatch v1 before December 15\n\n[\s\S]*one deadline/);
  for (const [key, s] of Object.entries(signals)) {
    const basis = draftBasis(s.person, { signal: key });
    assert.deepEqual(basis.evidence, s.evidence, key);
    // Both channels carry the same opening and question, so switching channel keeps what the draft is about.
    for (const channel of ['email', 'linkedin']) {
      const text = draftText(s.person, channel, { signal: key });
      assert.ok(text.includes(s.draft) && text.includes(s.question), key + ' ' + channel);
    }
  }
  // A post is cited as written and is the one source the draft rests on.
  const review = draftBasis('tomas', { post: 'review' });
  assert.equal(review.opening, 'On 12 Nov you posted on X: “Reviewing my 38th dependency upgrade this month. They all look the same.”');
  assert.deepEqual(review.evidence, ['review']);
  assert.match(draftBasis('priya', { post: 'interview' }).opening, /^On 29 Oct you told Freight Tech Weekly: “I was hired/);
  assert.match(draftBasis('marcus', { post: 'blog' }).opening, /^On 21 Nov you wrote in the Engineering blog: “Retiring Dispatch v1/);
  // Only the first paragraph of a long note is quoted.
  assert.ok(!draftBasis('wen', { post: 'factory' }).opening.includes('\n'));
  // No page offers a draft from a post any more. An address that carries one still opens the draft it
  // named, for every post the account holds.
  for (const key of heldPosts) assert.ok(draftText(evidence[key].author, 'linkedin', { post: key }).includes(evidence[key].quote.split('\n')[0]), key);
  // An origin counts only for the person it concerns. Anything else is that person's general draft.
  assert.deepEqual(draftOrigin('marcus', { signal: 'hiring' }), { signal: 'hiring' });
  assert.deepEqual(draftOrigin('dana', { signal: 'staffing' }), {});
  assert.deepEqual(draftOrigin('marcus', { post: 'dates' }), {});
  assert.deepEqual(draftOrigin('marcus', { signal: 'missing', post: 'blog' }), { post: 'blog' });
  assert.equal(draftText('dana', 'email', { signal: 'staffing' }), draftText('dana', 'email'));
  assert.deepEqual(draftBasis('marcus').evidence, people.marcus.evidence);
});

test('every draft action picks the channel that can reach the person and keeps where it was opened from', () => {
  // Email once a work address is found, LinkedIn until then.
  assert.deepEqual(
    Object.keys(people).map((k) => [k, draftChannel(k)]),
    [['marcus', 'email'], ['dana', 'email'], ['priya', 'linkedin'], ['tomas', 'linkedin'], ['ingrid', 'email'], ['wen', 'email'], ['jude', 'email'], ['lena', 'linkedin']],
  );
  for (const k of Object.keys(people)) assert.equal(draftChannel(k) === 'email', found(people[k].email), k);
  assert.equal(draftHref('tomas', { signal: 'backlog' }), '/halden-freight/people/tomas?draft=linkedin&signal=backlog');
  assert.equal(draftHref('marcus', { signal: 'deadline' }), '/halden-freight/people/marcus?draft=email&signal=deadline');
  // A post drafts on the author's reachable channel, wherever the post itself appeared.
  assert.equal(draftHref('tomas', { post: 'claude' }), '/halden-freight/people/tomas?draft=linkedin&post=claude');
  assert.equal(draftHref('marcus', { post: 'staffing' }), '/halden-freight/people/marcus?draft=email&post=staffing');
  assert.equal(draftHref('wen'), '/halden-freight/people/wen?draft=email');
  // Switching channel keeps the origin and the People list the profile was opened from.
  assert.equal(draftHref('marcus', { signal: 'deadline' }, 'linkedin', { filter: 'buying' }), '/halden-freight/people/marcus?filter=buying&draft=linkedin&signal=deadline');
});

test('an account with no intent signals still derives cleanly', () => {
  const saved = { ...signals };
  for (const key of Object.keys(signals)) delete signals[key];
  try {
    assert.equal(topKey(), undefined);
    assert.deepEqual(otherKeys(), []);
    assert.deepEqual(intentKeys(), []);
    assert.equal(hasRecord('intent', 'deadline'), false);
    assert.equal(hasRecord('tools', 'devin'), true);
  } finally {
    Object.assign(signals, saved);
  }
});

test('the overview sheet address stacks a source on a person and a person on a signal, and a post opens as a source', () => {
  assert.equal(sheetHref({}), '/halden-freight');
  assert.equal(sheetHref({ signal: 'deadline', person: 'marcus' }), '/halden-freight?signal=deadline&person=marcus');
  assert.deepEqual(sheetStack({}), { top: undefined, under: undefined, below: {} });
  assert.deepEqual(sheetStack({ signal: 'deadline' }), { top: 'signal', under: undefined, below: {} });
  // Order in the address does not matter. The layer order does.
  assert.deepEqual(sheetStack({ evidence: 'linkedin-marcus', person: 'marcus', signal: 'deadline' }), {
    top: 'evidence',
    under: 'person',
    below: { signal: 'deadline', person: 'marcus' },
  });
  assert.equal(sheetStack({ signal: 'deadline', view: 'related' }).top, 'signal');
  // A post is not a layer. An address that still names one is sent on to the post as a source: on the
  // signal that rests on it, with the way back to that signal.
  assert.equal(postSheetHref('dates'), '/halden-freight?signal=deadline&evidence=dates');
  assert.deepEqual(sheetStack({ signal: 'deadline', evidence: 'dates' }), { top: 'evidence', under: 'signal', below: { signal: 'deadline' } });
  // On the signal or the person the address already had open, it stays there.
  assert.equal(postSheetHref('dates', { signal: 'staffing' }), '/halden-freight?signal=staffing&evidence=dates');
  assert.equal(postSheetHref('blog', { person: 'marcus' }), '/halden-freight?person=marcus&evidence=blog');
  assert.equal(postSheetHref('review', { signal: 'backlog', person: 'tomas' }), '/halden-freight?signal=backlog&person=tomas&evidence=review');
  // One only a tool rests on opens on that tool, on its tab. One nothing rests on opens as a source alone.
  assert.equal(postSheetHref('claude'), '/halden-freight/tools/claude?evidence=claude');
  assert.equal(postSheetHref('metric'), '/halden-freight?evidence=metric');
});

test('a signal sheet steps in Intent order and relates signals and posts beyond its first source', () => {
  assert.deepEqual(intentKeys(), ['staffing', 'deadline', 'backlog', 'hiring', 'backfill', 'cto']);
  assert.deepEqual(relatedSignals('deadline'), ['staffing']);
  assert.deepEqual(relatedPosts('deadline'), ['dates']);
  for (const key of signalKeys()) assert.ok(!relatedPosts(key).includes(signals[key].evidence[0]), key);
  // Every post a signal rests on is one of that signal's own sources, and is shown on it.
  for (const key of signalKeys()) assert.ok(relatedPosts(key).every((post: string) => posts.includes(post) && signals[key].evidence.includes(post)), key);
});

test('account search covers every record kind, and every result opens a record that exists', () => {
  const index = searchIndex();
  const hits = (term: string) => index.filter((e) => [e.title, ...e.details].some((text) => text.toLowerCase().includes(term)));
  const scopes = (term: string) => hits(term).map((e) => e.scope + ':' + e.key);
  assert.deepEqual(scopes('java'), ['signals:deadline', 'people:marcus', 'people:priya', 'posts:dates', 'workflows:migration', 'facts:Tech stack']);
  // A source is found by the passage it is cited for: the build queue's own count of what Droid opened.
  assert.deepEqual(scopes('droid'), ['people:wen', 'posts:factory', 'tools:factory', 'workflows:remote', 'sources:build']);
  assert.equal(index.filter((e) => e.scope === 'people').length, Object.keys(people).length);
  // Every post the account holds is found by its words, also the one nothing rests on.
  assert.deepEqual(index.filter((e) => e.scope === 'posts').map((e) => e.key), heldPosts);
  assert.ok(heldPosts.includes('metric') && !posts.includes('metric'));
  // Every source the account holds is found once: a post as a post, a profile as its person, and every
  // other one as a source, under the name the pages give it.
  const profiles = Object.values(people).flatMap((p) => p.profiles);
  assert.deepEqual(index.filter((e) => e.scope === 'sources').map((e) => e.key), Object.keys(evidence).filter((k) => !heldPosts.includes(k) && !profiles.includes(k)));
  assert.deepEqual(index.filter((e) => e.scope === 'sources').map((e) => e.key), ['jobs', 'queue', 'rabbit', 'procurement', 'policy', 'org', 'build', 'sandboxes', 'workspaceStats', 'greptile', 'attribution', 'gateway']);
  for (const entry of index.filter((e) => e.scope === 'sources')) assert.deepEqual([entry.title, entry.details[0]], [sourceName(entry.key), evidence[entry.key].quote.replace(/\s+/g, ' ')], entry.key);
  assert.deepEqual(scopes('openrouter_api_key'), ['sources:gateway']);
  assert.deepEqual(scopes('awaiting review: 15'), ['sources:queue']);
  // Every tool observed is listed, confirmed or not, with every workflow and every vendor reference.
  assert.equal(index.filter((e) => e.scope === 'tools').length, Object.keys(toolsUsed).length);
  assert.deepEqual(unverifiedTools().map(([k]) => k), ['gateway']);
  assert.deepEqual(index.filter((e) => e.scope === 'workflows').map((e) => e.key), Object.keys(workflows));
  assert.deepEqual(index.filter((e) => e.scope === 'vendors').map((e) => e.key), Object.keys(vendors));
  assert.deepEqual(searchScopes.map(([key]) => key), [...new Set(index.map((e) => e.scope))]);
  for (const entry of index) {
    assert.ok(entry.title && entry.details.every(Boolean), entry.scope + ' ' + entry.key);
    // Facts have nothing to open, so Enter copies them instead.
    assert.equal(Boolean(entry.href), entry.scope !== 'facts', entry.key);
    if (!entry.href) continue;
    const address = new URL(entry.href, 'http://x');
    assert.ok(address.pathname.startsWith('/halden-freight'));
    for (const [name, key] of address.searchParams) {
      if (name === 'signal') assert.ok(signals[key], key);
      if (name === 'person') assert.ok(people[key], key);
      // A post is found by its words and opens as a source. No result opens a post as a record of its own.
      assert.notEqual(name, 'post', entry.key);
    }
    if (entry.scope === 'posts') {
      // On the signal or the tool that rests on it. One nothing rests on opens as a source by itself.
      const home = postHome(entry.key);
      assert.equal(entry.href, !home ? `/halden-freight?evidence=${entry.key}` : home.section === 'tools' ? `/halden-freight/tools/${home.key}?evidence=${entry.key}` : `/halden-freight?signal=${home.key}&evidence=${entry.key}`, entry.key);
    }
    // A source opens the passage it was found by, wherever it is read: its own key is the one in the address.
    if (entry.scope === 'sources' || entry.scope === 'posts') assert.equal(address.searchParams.get('evidence'), entry.key, entry.key);
    if (['tools', 'workflows', 'vendors'].includes(entry.scope)) {
      assert.equal(address.pathname, '/halden-freight/tools/' + entry.key);
      assert.ok(hasRecord('tools', entry.key), entry.key);
    }
    // A vendor reference cites the vendor's own pages, so it has no account source to open.
    assert.equal(Boolean(entry.source), entry.scope !== 'vendors', entry.key + ' source');
    if (entry.source) assert.ok(evidence[new URL(entry.source, 'http://x').searchParams.get('evidence')!], entry.key + ' source');
  }
});

test('account search lists an exact record title first, and that first row is the one Enter opens', () => {
  const index = searchIndex();
  const order = searchScopes.map(([key]) => key);
  const results = (term: string) => searchOrder(index, term, order);
  const first = (term: string) => results(term)[0];
  // The dialog highlights results(term)[0] and Enter opens it, so these are the records each search lands on.
  assert.equal(first('Factory Droid').href, '/halden-freight/tools/factory');
  assert.equal(first('  factory droid ').href, '/halden-freight/tools/factory');
  // Wen's row mentions Factory Droid too. It follows the tool whose title it is.
  assert.deepEqual(results('Factory Droid').map((e) => e.scope + ':' + e.key), ['tools:factory', 'people:wen']);
  assert.deepEqual([first('Capy').scope, first('Capy').href, first('Capy').meta], ['vendors', '/halden-freight/tools/capy', 'No confirmed use']);
  assert.deepEqual([first('OpenRouter').scope, first('OpenRouter').href, first('OpenRouter').meta], ['tools', '/halden-freight/tools/gateway', 'Unverified']);
  assert.equal(first('Dispatch Java 8 migration').href, '/halden-freight/tools/migration');
  assert.equal(first('Build-fix tickets').href, '/halden-freight/tools/remote');
  // A person and their posts share a title. The person comes first.
  assert.equal(first('Marcus Oyelaran').href, sheetHref({ person: 'marcus' }));
  // A title match outranks text under a title, and a title that starts with the search outranks one that holds it.
  assert.equal(first('droid').href, '/halden-freight/tools/factory');
  assert.equal(first('devin').href, '/halden-freight/tools/devin');
  // A record's own title still leads, and records come before the sources that mention them: the tool,
  // the workflow that names it, then the CI file whose passage holds its key.
  assert.deepEqual(results('openrouter').map((e) => e.scope + ':' + e.key), ['tools:gateway', 'workflows:routing', 'sources:gateway']);
  // A signal is found by what its sources add up to. Its row shows that line for that search and no
  // other: at rest the row is as it was.
  assert.deepEqual(results('staffing options').map((e) => e.scope + ':' + e.key), ['signals:staffing']);
  assert.deepEqual([shownDetail(first('staffing options'), 'staffing options'), shownDetail(first('staffing options'), '')], ['Marcus is evaluating staffing options for the migration.', undefined]);
  // A post nothing rests on is found by its own words, and opens as a source by itself.
  assert.deepEqual(results('one number').map((e) => [e.scope + ':' + e.key, e.href]), [['posts:metric', '/halden-freight?evidence=metric']]);
  // Ordering never drops or adds a match, and each scope's rows stay together so the list reads as it is stepped.
  for (const term of ['', 'java', 'droid', 'review', 'e', 'absent', 'staffing options']) {
    const plain = index.filter((e) => [e.title, ...e.details, ...(e.more ?? [])].some((text) => text.toLowerCase().includes(term)));
    const ordered = results(term);
    assert.deepEqual(new Set(ordered), new Set(plain), term);
    assert.equal(ordered.length, plain.length, term);
    const runsOfScope = ordered.map((e) => e.scope).filter((scope, i, all) => scope !== all[i - 1]);
    assert.equal(runsOfScope.length, new Set(runsOfScope).size, term);
  }
  // With nothing typed the list is the index as built.
  assert.deepEqual(results(''), index);
});

test('a row is found by text it shows only on a match, and shows the stretch of a long text around that match', () => {
  // A post as search holds it: the passage it is cited for as its own line, and its whole text beside it.
  const post = { scope: 'posts', title: 'Mae Jemison', details: ['The first line.'], more: ['The first line. Then the rest of the post.'] };
  assert.deepEqual([searchRank(post, 'mae jemison'), searchRank(post, 'first line'), searchRank(post, 'rest of the post'), searchRank(post, 'absent')], [0, 3, 3, -1]);
  // The row shows the first text that holds the search, and its own first line for a match on its title,
  // for a row found by meaning and at rest.
  assert.deepEqual(
    [shownDetail(post, 'first line'), shownDetail(post, 'rest of the post'), shownDetail(post, 'mae'), shownDetail(post, 'absent'), shownDetail(post, '')],
    ['The first line.', 'The first line. Then the rest of the post.', 'The first line.', 'The first line.', 'The first line.'],
  );
  assert.equal(shownDetail({ scope: 'signals', title: 'A signal with no line of its own', details: [] }, 'absent'), undefined);

  // A text that fits is shown whole. One hundred words of three letters: w00 starts at 0, w50 at 200.
  assert.equal(snippet('Platform team reopens six roles', 'six'), 'Platform team reopens six roles');
  const text = Array.from({ length: 100 }, (_, n) => 'w' + String(n).padStart(2, '0')).join(' ');
  assert.equal(text.indexOf('w50'), 200);
  // With no match, or one near the start, it is the start of the text, cut at a word and marked.
  assert.equal(snippet(text, '', 40), 'w00 w01 w02 w03 w04 w05 w06 w07 w08 w09…');
  assert.equal(snippet(text, 'w02', 40), 'w00 w01 w02 w03 w04 w05 w06 w07 w08 w09…');
  // A match further in is led up to by a few words, and the stretch is marked at both ends.
  assert.equal(snippet(text, 'w50', 40), '…w45 w46 w47 w48 w49 w50 w51 w52 w53 w54…');
  // At the end of the text there is nothing after it to mark.
  assert.equal(snippet(text, 'w99', 40), '…w94 w95 w96 w97 w98 w99');
  // A match longer than a row has room for is shown whole all the same.
  const long = 'w50 w51 w52 w53 w54 w55 w56 w57 w58 w59 w60 w61';
  assert.equal(snippet(text, long, 40), '…w45 w46 w47 w48 w49 ' + long + '…');
  // What a row shows always holds the match, so the dialog has it to mark.
  for (const needle of ['w00', 'w09', 'w10', 'w37', 'w63 w64', 'w98 w99']) assert.ok(snippet(text, needle).includes(needle) && snippet(text, needle).length <= SNIPPET + 2, needle);
});

test('Signals is one tab and one list, and an address under either old tab has one to land on', () => {
  // One tab where there were two. No tab is called Intent or Posts.
  assert.deepEqual(sample.tabs.map(([key, label]) => key + ':' + label), [':Overview', 'signals:Signals', 'tools:Agentic tools', 'people:People', 'org:Org chart', 'activity:Activity']);
  // A signal is the tab's own record. Records filed under `intent` get the same address.
  assert.equal(to('signals'), '/halden-freight/signals');
  assert.equal(to('signals', 'deadline'), '/halden-freight/signals/deadline');
  assert.equal(to('intent', 'deadline', { evidence: 'blog' }), '/halden-freight/signals/deadline?evidence=blog');
  assert.equal(to('intent'), '/halden-freight/signals');
  // A post has no address of its own. It opens as a source on the signal that rests on it, failing that
  // on the tool, and failing both over the Signals list. No address opens a post as a post.
  assert.equal(to('posts'), '/halden-freight/signals');
  assert.equal(to('posts', 'dates'), '/halden-freight/signals/deadline?evidence=dates');
  assert.equal(to('posts', 'blog'), '/halden-freight/signals/staffing?evidence=blog');
  assert.equal(to('posts', 'factory'), '/halden-freight/tools/factory?evidence=factory');
  assert.equal(to('posts', 'metric'), '/halden-freight/signals?evidence=metric');
  for (const key of heldPosts) assert.doesNotMatch(to('posts', key), /[?&]post=/, key);
  for (const key of heldPosts) assert.equal(new URL(to('posts', key), 'http://x').searchParams.get('evidence'), key);
  // Every other section is addressed as before.
  assert.equal(to('tools', 'factory', { evidence: 'build' }), '/halden-freight/tools/factory?evidence=build');
  // Run records and sources name a section by what its record is filed under. Each reads as Signals, and
  // a post a run recorded opens on the signal it supports.
  for (const run of Object.values(runs)) for (const [name, key] of run.outputs) if (['intent', 'posts'].includes(section(name))) assert.match(to(section(name), key), /^\/halden-freight\/signals\//);
  assert.equal(hasRecord('signals', 'deadline'), true);
  assert.equal(hasRecord('signals', 'dates'), false);
});

test('the recommended outreach is one person, a short note and the signals it rests on', () => {
  const outreach = sample.outreach()!;
  assert.equal(outreach.person, 'marcus');
  assert.ok(people[outreach.person] && buyingGroup.includes(outreach.person));
  // One or two sentences, and nothing that reads as a message to send.
  assert.ok(outreach.text.split(/(?<=[.!?])\s+/).length <= 2, outreach.text);
  assert.doesNotMatch(outreach.text, /^(hi|hello|dear)\b|subject:/i);
  // It rests on signals the account holds, and each of those has a source to open.
  assert.deepEqual(outreach.signals, ['staffing', 'deadline']);
  for (const key of outreach.signals) assert.ok(signals[key] && evidence[signals[key].evidence[0]], key);
  // A reason to write now is there only because a signal it cites is dated.
  assert.ok(outreach.whyNow && outreach.signals.some((key) => signals[key].date));
  // A signal the account no longer holds is not linked, and an account with no recommendation has none.
  const saved = account.outreach;
  try {
    account.outreach = { ...saved, signals: ['staffing', 'gone'] };
    assert.deepEqual(sample.outreach()!.signals, ['staffing']);
    // A recommendation that links no post has no such part, as the sample's has none. One that does is
    // drawn with the posts that come with it, each with its own words and an https address to open. A
    // post is no record of its own here: the key of a source, an entry with no words and one whose
    // address is not a page are not drawn, and the note then stands as it was.
    assert.equal('posts' in outreach, false);
    const post = { url: 'https://x.example/marcus/status/1', on: 'x', handle: '@marcus', date: '21 Nov 2026', quote: 'If you have staffed a migration like this, I would like to hear how.' };
    account.outreach = { ...saved, posts: [post, { ...post, url: 'javascript:void(0)' }, { ...post, quote: '' }, 'blog', null] };
    assert.deepEqual(sample.outreach(), { ...outreach, posts: [post] });
    account.outreach = { ...saved, posts: ['blog', null] };
    assert.deepEqual(sample.outreach(), outreach);
    account.outreach = { ...saved, person: 'nobody' };
    assert.equal(sample.outreach(), null);
    account.outreach = undefined;
    assert.equal(sample.outreach(), null);
  } finally {
    account.outreach = saved;
  }
});

test('the block opens on the open person’s recommendation, steps one at a time and stops at each end', () => {
  const people = ['marcus', 'dana', 'priya'];
  // A link to a person the block recommends opens it on their recommendation. Anyone else, another kind
  // of record or nothing open leaves it on the first.
  assert.deepEqual([deckStart(people), deckStart(people, 'priya'), deckStart(people, 'wen'), deckStart(people, ' '), deckStart([], 'marcus')], [0, 2, 0, 0, 0]);
  // One step at a time. The list is ranked, so it stops at each end and never wraps round.
  assert.deepEqual([deckStep(0, 3, 1), deckStep(1, 3, 1), deckStep(2, 3, 1), deckStep(2, 3, -1), deckStep(0, 3, -1), deckStep(0, 1, 1), deckStep(0, 0, 1)], [1, 2, 2, 1, 0, 0, 0]);
  assert.deepEqual([deckPlace(0, 4), deckPlace(3, 4)], ['1 of 4', '4 of 4']);
});

test('the others kept beside the recommended one are each for somebody else, with their own note, reason and signals', () => {
  // The sample holds the one recommendation, and its block shows that and nothing more.
  assert.equal(account.additionalOutreach, undefined);
  assert.deepEqual(sample.outreaches(), [sample.outreach()]);
  const first = sample.outreach()!;
  const dana = { person: 'dana', text: 'Dana runs the team the migration lands on. Ask what a first batch would have to prove.', signals: ['deadline', 'gone'] };
  const saved = account.outreach;
  try {
    // The recommended one leads and is unchanged. The second is its own: another person, their note, no
    // reason to write now because it gave none, and only the signals the account holds.
    account.additionalOutreach = [dana];
    assert.deepEqual(sample.outreaches(), [first, { person: 'dana', text: dana.text, whyNow: undefined, signals: ['deadline'] }]);
    assert.deepEqual(sample.outreach(), first);
    // Each opens its own person and has a draft of its own to open.
    assert.deepEqual(sample.outreaches().map((o) => [sample.sheetHref({ person: o.person }), sample.hasDraft(o.person)]), [['/halden-freight?person=marcus', true], ['/halden-freight?person=dana', true]]);
    // The others follow in the order saved, each for somebody else: never the recommended person again,
    // never the same person twice, and never someone the account does not hold. The first saved for a
    // person is theirs.
    account.additionalOutreach = [{ ...dana, person: 'marcus' }, { ...dana, person: 'nobody' }, null, { ...dana, person: 'priya', whyNow: 'Budget closes this month.' }, dana, { ...dana, text: 'A later note for Dana.' }];
    assert.deepEqual(sample.outreaches().map((o) => [o.person, o.whyNow, o.text === dana.text]), [['marcus', first.whyNow, false], ['priya', 'Budget closes this month.', true], ['dana', undefined, true]]);
    for (const none of [[], [{ ...dana, person: 'marcus' }], 'dana', null]) {
      account.additionalOutreach = none;
      assert.deepEqual(sample.outreaches(), [first]);
    }
    // Five in all at the most, the recommended one first. A record that holds more shows its first five,
    // and one that holds fewer shows those: nothing is made up to fill the block.
    const more = ['dana', 'priya', 'tomas', 'ingrid', 'wen', 'jude'].map((person) => ({ ...dana, person, text: 'Ask ' + person + ' what a first batch would have to prove.' }));
    account.additionalOutreach = more;
    assert.deepEqual([OUTREACH_MOST, sample.outreaches().map((o) => o.person)], [5, ['marcus', 'dana', 'priya', 'tomas', 'ingrid']]);
    assert.deepEqual(sample.outreaches().map((o) => sample.sheetHref({ person: o.person })).slice(3), ['/halden-freight?person=tomas', '/halden-freight?person=ingrid']);
    account.additionalOutreach = more.slice(0, 3);
    assert.deepEqual(sample.outreaches().map((o) => o.person), ['marcus', 'dana', 'priya', 'tomas']);
    // With the recommended one not shown, the others that stand keep their order, five at the most.
    account.additionalOutreach = more;
    account.outreach = undefined;
    assert.deepEqual(sample.outreaches().map((o) => o.person), ['dana', 'priya', 'tomas', 'ingrid', 'wen']);
    account.outreach = saved;
    // When the recommended one is not shown, a suggestion beside it that stands is shown alone. With
    // neither there is nothing, and the block says there is no recommendation.
    account.additionalOutreach = [dana];
    account.outreach = undefined;
    assert.deepEqual([sample.outreach(), sample.outreaches().map((o) => o.person)], [null, ['dana']]);
    account.additionalOutreach = undefined;
    assert.deepEqual(sample.outreaches(), []);
  } finally {
    account.outreach = saved;
    delete account.additionalOutreach;
  }
});

test('resolved tool identities drive Logo Link and distinguish legacy Hermes observations by vendor', () => {
  assert.equal(toolDomain('Hermes', 'Nous Research'), 'hermesagent.com');
  assert.equal(toolDomain('Hermes'), undefined);
  assert.equal(toolDomain('Hermes', 'Unrelated'), undefined);
  const previous = process.env.NEXT_PUBLIC_LOGO_CLIENT_ID;
  try {
    process.env.NEXT_PUBLIC_LOGO_CLIENT_ID = 'test-client';
    const mark = markFor('Quill', 'Snowfinch Labs', 'quill-agent.dev');
    assert.equal(new URL(mark.logo!).searchParams.get('domain'), 'quill-agent.dev');
    assert.deepEqual(markFor('Quill', undefined, 'https://invalid.example/path'), { letter: 'Q' });
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_LOGO_CLIENT_ID;
    else process.env.NEXT_PUBLIC_LOGO_CLIENT_ID = previous;
  }
});
