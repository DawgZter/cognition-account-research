// Everything the views derive from the fixture lives here, so pages stay declarative and tests need no browser.
import * as data from './data.ts';

type Rec = Record<string, any>;
export const account: any = data.account;
export const people: Rec = data.people;
export const evidence: Rec = data.evidence;
export const signals: Rec = data.signals;
export const toolsUsed: Rec = data.toolsUsed;
export const workflows: Rec = data.workflows;
export const vendors: Rec = data.vendorComparisons;
export const runs: Rec = data.runs;
export const posts: string[] = data.posts;
export const buyingGroup: string[] = data.buyingGroup;
export const categories: any[] = data.agenticCategories;
export const movedSignals: Rec = data.movedSignals;

// A refresh replays the fixed snapshot. It never advances evidence timestamps.
export const replayRun = {
  ...runs.refresh,
  name: 'Account refresh',
  summary: 'Four buying-group contact fields available. Source dates unchanged.',
  steps: ['Loaded the saved Dispatch queue.', 'Recounted work email and phone fields.'],
};
export const runFor = (k: string) => (k === 'replay' ? replayRun : runs[k]);

export const plural = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's');
export const has = (set: Rec, key?: string | null) => typeof key === 'string' && Object.hasOwn(set, key);
export const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) || '';

// ---------------------------------------------------------------- Addresses
export const base = '/' + account.slug;
export const tabs: [string, string][] = [
  ['', 'Overview'],
  ['tools', 'Agentic tools'],
  ['intent', 'Intent'],
  ['people', 'People'],
  ['org', 'Org chart'],
  ['posts', 'Posts'],
  ['activity', 'Activity'],
];
type Query = Record<string, string | null | undefined>;
export function to(section = '', key?: string | null, query: Query = {}) {
  const q = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) if (value) q.set(name, value);
  const path = base + (section ? '/' + section : '') + (key ? '/' + encodeURIComponent(key) : '');
  return path + (q.size ? '?' + q : '');
}
// The first preview used index.html and org-chart.html with query strings. Those bookmarks still land.
const sections: Rec = { overview: '', footprint: 'tools', intent: 'intent', people: 'people', posts: 'posts', activity: 'activity' };
export function legacyPath(params: URLSearchParams, chart = false) {
  const slug = params.get('account') || account.slug;
  const tab = chart ? 'org' : params.get('tab') || 'overview';
  let section = chart ? 'org' : sections[tab];
  let key = params.get('id');
  if (tab === 'intent' && has(movedSignals, key)) {
    section = 'tools';
    key = movedSignals[key!];
  }
  const q = new URLSearchParams();
  for (const name of ['q', 'filter', 'draft', 'evidence']) if (params.get(name)) q.set(name, params.get(name)!);
  const path = '/' + encodeURIComponent(slug) + '/' + (section ?? encodeURIComponent(tab)) + (key ? '/' + encodeURIComponent(key) : '');
  return path.replace(/\/$/, '') + (q.size ? '?' + q : '');
}

// ---------------------------------------------------------------- Sources and dates
export function sourceKind(k: string) {
  const s = evidence[k];
  if (s.source.startsWith('X')) return 'x';
  if (s.source.startsWith('LinkedIn')) return 'linkedin';
  if (s.path.startsWith('github.')) return 'github';
  if (s.source === 'Freight Tech Weekly') return 'press';
  if (s.source === 'BuildConf talk') return 'talk';
  if (s.path.startsWith('haldenfreight.')) return 'halden';
  return 'doc';
}
// Link text names the specific source, such as "Tomás Arrieta on X" or "carrier-sdk #418".
export function sourceName(k: string) {
  const s = evidence[k];
  if (s.label) return s.label;
  if (s.author && (s.source === 'X' || s.source === 'LinkedIn')) return people[s.author].name + ' on ' + s.source;
  return s.source;
}
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function parseDate(text: string) {
  const parts = text.split(' ');
  const [day, month, year] = parts.length === 3 ? parts : [null, ...parts];
  const m = months.indexOf(month!);
  return {
    time: Date.UTC(Number(year), m, day ? Number(day) : 1),
    iso: year + '-' + String(m + 1).padStart(2, '0') + (day ? '-' + String(day).padStart(2, '0') : ''),
  };
}
// Ages count back from the snapshot date. The fixture never reads the clock.
const today = parseDate(account.snapshot).time;
export const daysAgo = (text: string) => Math.round((today - parseDate(text).time) / 864e5);
export const shortDate = (text: string) => text.replace(/ \d{4}$/, '');
export function age(text: string) {
  const days = daysAgo(text);
  if (days < 0) return 'in ' + plural(-days, 'day');
  if (days === 0) return shortDate(text);
  if (days < 14) return plural(days, 'day');
  if (days < 63) return Math.floor(days / 7) + ' weeks';
  return Math.floor(days / 30) + ' months';
}

// ---------------------------------------------------------------- People and contact
export const found = (value: string) => value.includes('@') || value.startsWith('+');
export const initials = (name: string) => name.split(' ').map((n) => n[0]).join('');
export const reportsOf = (k: string) => Object.keys(people).filter((key) => people[key].manager === k);
// Work contact is two fields a person: the work email and the work phone. Every count of contact fields, on a
// profile or across the buying group, counts these two and nothing else.
export const workContact = (k: string): string[] => [people[k].email, people[k].phone];
export const contactFields = () => buyingGroup.flatMap(workContact);
export const contactCount = (k: string) => `${workContact(k).filter(found).length} of ${workContact(k).length} work fields`;
// The buying-group people the contact progress is still short on: a work email or a work phone is not found.
export const contactGaps = () => buyingGroup.filter((k) => !workContact(k).every(found));

// ---------------------------------------------------------------- Signals
export const signalKeys = () => Object.keys(signals);
// A deadline's date is when it falls due, and is labelled so. Every other signal shows the date it happened.
export const fallsDue = (k: string) => signals[k].kind === 'Deadline' || parseDate(signals[k].date).time > today;
export const signalWhen = (k: string) => (fallsDue(k) ? 'Due ' : '') + shortDate(signals[k].date);
export const topKey = () => signalKeys()[0];
export const otherKeys = () =>
  signalKeys()
    .slice(1)
    .sort((a, b) => parseDate(signals[b].date).time - parseDate(signals[a].date).time);
export const relatedSignals = (k: string) =>
  signalKeys().filter((o) => o !== k && signals[o].evidence.some((key: string) => signals[k].evidence.includes(key)));

// ---------------------------------------------------------------- Posts and tools
export const postChannel = (k: string) => {
  const kind = sourceKind(k);
  if (kind === 'x' || kind === 'linkedin') return kind;
  return kind === 'halden' && evidence[k].source !== 'Engineering blog' ? 'notes' : 'articles';
};
export const postTool = (k: string) =>
  Object.entries(toolsUsed).find(([, t]) => t.feedbackPost === k || t.evidence.includes(k));
export const filters: Record<string, Record<string, [string, (k: string) => boolean]>> = {
  people: {
    buying: ['Buying group', (k) => buyingGroup.includes(k)],
    // Where the contact progress leads: the buying group with a work email or phone still to find.
    gaps: ['Buying group contact gaps', (k) => contactGaps().includes(k)],
    missing: ['Missing contact', (k) => !found(people[k].email) && !found(people[k].phone)],
    x: ['Posts on X', (k) => posts.some((key) => evidence[key].author === k && sourceKind(key) === 'x')],
  },
  posts: {
    x: ['X', (k) => postChannel(k) === 'x'],
    linkedin: ['LinkedIn', (k) => postChannel(k) === 'linkedin'],
    articles: ['Blogs and interviews', (k) => postChannel(k) === 'articles'],
    notes: ['Internal notes', (k) => postChannel(k) === 'notes'],
    tools: ['Mentions a tool', (k) => Boolean(postTool(k))],
  },
  org: {
    buying: ['Buying group', (k) => buyingGroup.includes(k)],
  },
};
// Posts narrow three ways at once: a channel filter, one author, and a search over what the row shows.
export const matchPosts = (term: string, filter: string, author = '') => {
  const needle = term.toLowerCase().trim();
  return posts.filter((k) => {
    const s = evidence[k],
      p = people[s.author];
    return (
      (!filter || filters.posts[filter][1](k)) &&
      (!author || s.author === author) &&
      [p.name, p.handle || '', s.source, s.quote].join(' ').toLowerCase().includes(needle)
    );
  });
};
// Everyone with a post, most posts first.
export const postAuthors = () =>
  [...new Set(posts.map((k) => evidence[k].author as string))]
    .map((k): [string, number] => [k, posts.filter((key) => evidence[key].author === k).length])
    .sort((a, b) => b[1] - a[1]);

// ---------------------------------------------------------------- Org chart
// The chart reads top-down: each manager, then their identified reports. People with no confirmed reporting
// line are not on it, so they follow in fixture order. The inspector steps through people in this order.
export function orgPlaced(): string[] {
  const root = Object.keys(people).find((k) => !people[k].manager && reportsOf(k).length > 0);
  const walk = (k: string): string[] => [k, ...reportsOf(k).flatMap(walk)];
  return root ? walk(root) : [];
}
export const orgLoose = () => Object.keys(people).filter((k) => !orgPlaced().includes(k));
export const orgKeys = (filter = '') => [...orgPlaced(), ...orgLoose()].filter((k) => !filter || filters.org[filter][1](k));
// The brief that names the open seat is also the source for every reporting line on the chart.
export const orgSource: string = account.openSeat.evidence;

// ---------------------------------------------------------------- Enrichment
// Contact lookups still running, by person. These are the fields a refresh animates.
export const pendingLookups = (): [string, string[]][] =>
  Object.keys(people)
    .map((k): [string, string[]] => [
      k,
      [
        ['Email', people[k].email],
        ['Phone', people[k].phone],
      ]
        .filter(([, value]) => value === 'Pending lookup')
        .map(([label]) => label),
    ])
    .filter(([, fields]) => fields.length > 0);
export const matchPeople = (term: string, filter: string) => {
  const needle = term.toLowerCase().trim();
  return Object.keys(people).filter(
    (k) =>
      (!filter || filters.people[filter][1](k)) &&
      [people[k].name, people[k].title, people[k].role, people[k].team].join(' ').toLowerCase().includes(needle),
  );
};
const toolOrder = () => account.summary.tools.map(([key]: [string]) => key);
const rank = (key: string) => (toolOrder().includes(key) ? toolOrder().indexOf(key) : toolOrder().length);
export const confirmedTools = () =>
  Object.entries(toolsUsed)
    .filter(([, t]) => categories.some((c) => c.name === t.category))
    .sort(([a], [b]) => rank(a) - rank(b));
// Tools seen at the account that no research category confirms, such as a key name in a CI workflow.
export const unverifiedTools = () => Object.entries(toolsUsed).filter(([, t]) => !categories.some((c) => c.name === t.category));
// One card per research category, plus findings outside them and vendor lookups when searching.
export function toolResults(term: string) {
  const needle = term.trim().toLowerCase();
  const matches = Object.entries(toolsUsed)
    .filter(([, t]) => [t.name, t.location, t.team, t.category, t.mode, t.status].join(' ').toLowerCase().includes(needle))
    .sort(([a], [b]) => rank(a) - rank(b));
  const cards = categories.flatMap(({ name, checked = [] }) => {
    const findings = matches.filter(([, t]) => t.category === name);
    const known = name.toLowerCase().includes(needle);
    const checkedVendors = checked.filter((key: string) => known || vendors[key].name.toLowerCase().includes(needle));
    if (!known && !findings.length && !checkedVendors.length) return [];
    const labels = [...new Set(confirmedTools().filter(([, t]) => t.category === name).map(([, t]) => t.signal))];
    return [{ name, findings, checkedVendors, labels: labels.length ? labels : ['Unknown'] }];
  });
  const loose = matches.filter(([, t]) => !categories.some((c) => c.name === t.category));
  const vendorMatches = needle
    ? Object.entries(vendors).filter(([, v]) => [v.name, v.summary].join(' ').toLowerCase().includes(needle))
    : [];
  return { cards, loose, vendorMatches };
}
export const coveredCategories = () => categories.filter((c) => confirmedTools().some(([, t]) => t.category === c.name)).length;

// ---------------------------------------------------------------- Records
const recordSets = (): Rec => ({
  intent: signals,
  people,
  org: people,
  posts: Object.fromEntries(posts.map((k) => [k, evidence[k]])),
  activity: { ...runs, replay: replayRun },
  tools: { comparisons: true, ...workflows, ...toolsUsed, ...vendors },
});
export const hasRecord = (section: string, key: string) => has(recordSets()[section] || {}, key);
export function nameFor(section: string, key: string) {
  switch (section) {
    case 'intent':
      return signals[key].title;
    case 'people':
    case 'org':
      return people[key].name;
    case 'posts':
      return people[evidence[key].author].name + ' · ' + evidence[key].source;
    case 'activity':
      return runFor(key).name;
    default:
      return key === 'comparisons' ? 'Vendor comparisons' : (workflows[key] || toolsUsed[key] || vendors[key]).name;
  }
}
export const tabLabel: Rec = { intent: 'Intent', people: 'People', org: 'Org chart', posts: 'Posts', activity: 'Activity', tools: 'Agentic tools' };
// Summary highlights and run records were written against the first preview's section names.
export const section = (name: string) => (name === 'footprint' ? 'tools' : name);

// ---------------------------------------------------------------- Drafts
// A draft goes out on a channel that can reach the person: email once a work address is found, LinkedIn until
// then. Every draft action picks its channel here, so a signal, a post and a profile agree.
export const draftChannel = (k: string) => (found(people[k].email) ? 'email' : 'linkedin');
export const draftLabel: Record<string, string> = { email: 'Draft email', linkedin: 'LinkedIn note' };
// Where a draft was opened from. It rides in the draft's address, so switching channel, opening a source and
// coming back all keep it. An origin counts only for the person it concerns: a signal for its owner, a post
// for its author. Anything else falls back to the person's general draft.
export type DraftOrigin = { signal?: string | null; post?: string | null };
export function draftOrigin(k: string, from: DraftOrigin = {}): { signal?: string; post?: string } {
  if (has(signals, from.signal) && signals[from.signal!].person === k) return { signal: from.signal! };
  if (from.post && posts.includes(from.post) && evidence[from.post].author === k) return { post: from.post };
  return {};
}
export const draftHref = (k: string, from: DraftOrigin = {}, channel = draftChannel(k), keep: Query = {}) =>
  to('people', k, { ...keep, draft: channel, ...draftOrigin(k, from) });
// A post is cited in its author's own words: when, where, then the first paragraph as written.
function citePost(k: string) {
  const s = evidence[k],
    kind = sourceKind(k);
  const where = kind === 'x' ? 'you posted on X' : kind === 'linkedin' ? 'you posted on LinkedIn' : kind === 'press' ? 'you told ' + s.source : 'you wrote in the ' + s.source;
  return `On ${shortDate(s.date)} ${where}: “${s.quote.split('\n')[0]}”`;
}
// What the draft says and the sources it rests on. A signal brings its own subject, opening and question. A
// post opens on the post itself. Both come from the fixture, as the person's general draft does.
export function draftBasis(k: string, from: DraftOrigin = {}) {
  const p = people[k],
    { signal, post } = draftOrigin(k, from);
  const s = signal ? signals[signal] : null;
  return {
    signal,
    post,
    subject: (s?.subject || p.subject) as string,
    opening: (s?.draft || (post ? citePost(post) : p.draft)) as string,
    question: (s?.question || p.question) as string,
    evidence: (s ? s.evidence : post ? [post] : p.evidence) as string[],
  };
}
export function draftParts(k: string, channel: string, from: DraftOrigin = {}) {
  const first = people[k].name.split(' ')[0],
    { opening, question } = draftBasis(k, from);
  return channel === 'linkedin' ? [`Hi ${first}, ${opening} ${question}`] : [`Hi ${first},`, opening, question, account.rep.name.split(' ')[0]];
}
export const draftText = (k: string, channel: string, from: DraftOrigin = {}) =>
  (channel === 'email' ? 'Subject: ' + draftBasis(k, from).subject + '\n\n' : '') + draftParts(k, channel, from).join('\n\n');

// ---------------------------------------------------------------- Overview inspector
// On the overview a record opens in a sheet over the page. The address carries the open record, so a reload
// or a shared link lands on the same sheet. Layers stack in this order: a source sits on a post, a post on a
// person, a person on a signal. The top one shows, and Back peels it off.
export type SheetState = { signal?: string; person?: string; post?: string; evidence?: string; view?: string };
export const sheetLayers = ['signal', 'person', 'post', 'evidence'] as const;
export const sheetHref = (state: SheetState) => to('', null, state);
export function sheetStack(state: SheetState) {
  const open = sheetLayers.filter((name) => state[name]);
  const top = open[open.length - 1];
  const under = open[open.length - 2];
  const below: SheetState = {};
  for (const name of open.slice(0, -1)) below[name] = state[name];
  return { top, under, below };
}
export function sheetLabel(layer: string, key: string) {
  if (layer === 'signal') return signals[key].title;
  if (layer === 'person') return people[key].name;
  if (layer === 'post') return people[evidence[key].author].name + ' on ' + evidence[key].source;
  return sourceName(key);
}
// Posts that mention a tool sit with that tool. The overview lists what the buyers said about the work itself.
export const overviewPosts = () => posts.filter((k) => !postTool(k)).slice(0, 6);
// What else a signal rests on: signals sharing a source, and posts cited beyond its first source.
export const relatedPosts = (k: string) => signals[k].evidence.slice(1).filter((key: string) => posts.includes(key));
export const firstSentence = (text: string) => text.split('. ')[0].replace(/\.$/, '');
export const kindTone = (kind: string) => (kind === 'Deadline' ? 'amber' : '');

// ---------------------------------------------------------------- Account search
// Built on the server and handed to the search dialog, so the fixture itself stays out of the browser bundle.
// Only text the result row can show is searchable, so every match can be seen and highlighted.
// Everything with a record of its own is here: signals, people, posts, every tool observed whether or not it
// is confirmed, the workflows they run in, and the vendor references. lib/search.ts orders the matches.
export type SearchEntry = {
  scope: 'signals' | 'people' | 'posts' | 'tools' | 'workflows' | 'vendors' | 'facts';
  key: string;
  title: string;
  details: string[];
  meta?: string;
  tag?: string;
  tone?: string;
  photo?: string;
  initials?: string;
  href?: string;
  source?: string;
};
export const searchScopes: [SearchEntry['scope'], string][] = [
  ['signals', 'Signals'],
  ['people', 'People'],
  ['posts', 'Posts'],
  ['tools', 'Tools'],
  ['workflows', 'Workflows'],
  ['vendors', 'Vendors'],
  ['facts', 'Facts'],
];
export function searchIndex(): SearchEntry[] {
  const face = (k: string) => ({ photo: people[k].photo, initials: initials(people[k].name) });
  return [
    ...intentKeys().map((k): SearchEntry => {
      const s = signals[k];
      return {
        scope: 'signals',
        key: k,
        title: s.title,
        details: s.qualifier ? [s.qualifier] : [],
        tag: s.kind,
        tone: kindTone(s.kind),
        meta: shortDate(s.date),
        href: sheetHref({ signal: k }),
        source: sheetHref({ signal: k, evidence: s.evidence[0] }),
      };
    }),
    ...Object.keys(people).map((k): SearchEntry => {
      const p = people[k];
      return {
        scope: 'people',
        key: k,
        title: p.name,
        details: [firstSentence(p.short), p.title, p.team],
        meta: p.role,
        ...face(k),
        href: sheetHref({ person: k }),
        source: sheetHref({ person: k, evidence: p.profiles[0] }),
      };
    }),
    ...posts.map((k): SearchEntry => {
      const s = evidence[k];
      return {
        scope: 'posts',
        key: k,
        title: people[s.author].name,
        details: [s.quote.replace(/\s+/g, ' ')],
        meta: age(s.date),
        ...face(s.author),
        href: sheetHref({ post: k }),
        source: sheetHref({ post: k, evidence: k }),
      };
    }),
    ...confirmedTools().map(([k, t]): SearchEntry => ({
      scope: 'tools',
      key: k,
      title: t.name,
      details: [t.summary.replace(/\.$/, ''), t.category],
      meta: t.signal,
      tone: t.signal === 'Pilot' ? 'amber' : k === 'devin' ? 'blue' : '',
      href: to('tools', k),
      source: to('tools', k, { evidence: t.evidence[0] }),
    })),
    // A tool seen outside the research categories is unverified, as its panel on Agentic tools says.
    ...unverifiedTools().map(([k, t]): SearchEntry => ({
      scope: 'tools',
      key: k,
      title: t.name,
      details: [t.summary.replace(/\.$/, ''), t.category],
      meta: 'Unverified',
      tone: 'hollow',
      href: to('tools', k),
      source: to('tools', k, { evidence: t.evidence[0] }),
    })),
    ...Object.entries(workflows).map(([k, w]): SearchEntry => ({
      scope: 'workflows',
      key: k,
      title: w.name,
      details: [w.today.replace(/\.$/, ''), w.mode, w.team === w.group ? w.team : w.team + ' · ' + w.group],
      meta: w.fit,
      href: to('tools', k),
      source: to('tools', k, { evidence: w.evidence[0] }),
    })),
    // A vendor is product knowledge with no account source behind it, so it has a record to open and no source.
    ...Object.entries(vendors).map(([k, v]): SearchEntry => ({
      scope: 'vendors',
      key: k,
      title: v.name,
      details: [v.summary],
      meta: 'No confirmed use',
      tone: 'hollow',
      href: to('tools', k),
    })),
    ...[['Website', account.domain], ...account.facts].map(
      ([label, value]: [string, string]): SearchEntry => ({ scope: 'facts', key: label, title: label, details: [value] }),
    ),
  ];
}
// The order signals appear in on the overview, on Intent and in the inspector's stepper: the strongest, then
// the rest with the latest date first.
export const intentKeys = () => signalKeys().slice(0, 1).concat(otherKeys());
