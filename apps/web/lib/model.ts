// Everything the views derive from an account's data lives here, so pages stay declarative and tests need no browser.
// One model is built per account: the fictional sample from lib/data.ts, or an account researched from a domain,
// which lib/live-model.ts puts into the same shape. Pages and components read the model of the request they
// serve (lib/scope.ts), so both kinds of account are drawn by the same code.
import * as fixture from './data.ts';
import { OUTREACH_MOST } from './outreach-deck.ts';
import { toolMark as markFor, type ToolMark } from './tool-logos.ts';

type Rec = Record<string, any>;
type Query = Record<string, string | null | undefined>;
// What an account brings. The sample fills every part. A researched account leaves empty what no provider
// collects and says so in `account.unsupported`.
export type Dataset = {
  account: any;
  people: Rec;
  // Every source the account holds, by key. A record that carries `receipt` holds words a provider
  // captured of a job post or of a LinkedIn post or comment (lib/source-receipts.ts): as `whole` beside
  // the passage it is cited for, or, where nothing cites it, as its `quote`, with no author. One nothing
  // cites is found by account search and opens as a source. It is on no page and no list.
  evidence: Rec;
  signals: Rec;
  toolsUsed: Rec;
  workflows: Rec;
  vendorComparisons: Rec;
  runs: Rec;
  // Every post the account holds in its author's own words, by its source's key. Holding one puts it on
  // no list: a post is shown as a source of the signal or the tool that rests on it (createModel).
  posts: string[];
  // Sources nothing on a page rests on, by key: posts a search returned under an account that stands as
  // their author's (xPosts in lib/live-model.ts). Account search finds them and each opens as a source.
  // They are on no page and no list, and none is a signal for having been read. The sample has none.
  corpus?: string[];
  buyingGroup: string[];
  agenticCategories: any[];
  // The run a local refresh replays. Only the sample has one.
  replayRun?: any;
  // Results that have no record of their own here, such as everyone else on a researched account's org chart.
  search?: { scopes: [string, string][]; entries: SearchEntry[] };
};

// ---------------------------------------------------------------- Shared by every account
export const plural = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's');
export const has = (set: Rec, key?: string | null) => typeof key === 'string' && Object.hasOwn(set, key);
export const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) || '';
// Signals is one tab and one list: what bears on when and why to reach out. What the account's people said
// in public is part of it as the sources its signals rest on, never as a list of posts beside them. There
// were two tabs, Intent and Posts, and addresses under either still land here (see `to` in createModel and
// the two redirecting routes).
//
// A signal that rests on a post is a signal of that kind, in the one list: its row carries the mark of
// each place it rests on, X among them, and the list is narrowed by where signals come from and by their
// type (the feed, in createModel). So a post on X that bears on what a rep does is found in the list
// everyone opens, and picked out there, with no list of posts to go to.
export const tabs: [string, string][] = [
  ['', 'Overview'],
  ['signals', 'Signals'],
  ['tools', 'Agentic tools'],
  ['people', 'People'],
  ['org', 'Org chart'],
  ['activity', 'Activity'],
];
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
export const shortDate = (text: string) => text.replace(/ \d{4}$/, '');
// A contact field holds the value that was found, or the state of its lookup in words. A lookup still to
// settle is either running now or waiting: `Looking up` is one a run has started and not finished, and
// `Pending lookup` is one nothing has started yet. Only the first is drawn as busy. The rest are outcomes.
export const LOOKING_UP = 'Looking up';
export const PENDING = 'Pending lookup';
export const lookupStates = [LOOKING_UP, PENDING, 'Not found', 'Not looked up', 'Lookup failed'];
export const found = (value: string) => Boolean(value) && !lookupStates.includes(value);
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
// Records keep the section names they were filed under. A signal is filed under `intent` and a post under
// `posts`. Both read as Signals: a post is opened on the signal it supports.
export const tabLabel: Rec = { signals: 'Signals', intent: 'Signals', people: 'People', org: 'Org chart', posts: 'Signals', activity: 'Activity', tools: 'Agentic tools' };
// Summary highlights and run records were written against the first preview's section names.
export const section = (name: string) => (name === 'footprint' ? 'tools' : name);
export const draftLabel: Record<string, string> = { email: 'Draft email', linkedin: 'LinkedIn note' };
export const firstSentence = (text: string) => text.split('. ')[0].replace(/\.$/, '');
export const kindTone = (kind: string) => (kind === 'Deadline' ? 'amber' : '');
// Where a draft was opened from. It rides in the draft's address, so switching channel, opening a source and
// coming back all keep it. An origin counts only for the person it concerns: a signal for its owner, a post
// for its author. Anything else falls back to the person's general draft. No page offers a draft from a
// post any more. An address that carries one still opens the draft it named.
export type DraftOrigin = { signal?: string | null; post?: string | null };
// On the overview a record opens in a sheet over the page. The address carries the open record, so a reload
// or a shared link lands on the same sheet. Layers stack in this order: a source sits on a person, a person
// on a signal. The top one shows, and Back peels it off. A post is not a layer: it is a source, and opens as
// one on the signal it supports.
export type SheetState = { signal?: string; person?: string; evidence?: string; view?: string };
// Who to write to and what to raise with them: one person, a short note, a reason to write now when the
// account holds one, and the signals the note rests on. `posts` are posts that person wrote which explain
// the note, each as it was saved with the recommendation: the address it opens, the network it is on and
// the account there when its address names one, the day it was written, and its own words. A post is
// no record of its own here and is on no list. It is set only when there is one.
export type SuggestedPost = { url: string; on: string; handle?: string; date: string; when?: string; quote: string };
export type Suggestion = { person: string; text: string; whyNow?: string; signals: string[]; posts?: SuggestedPost[] };
// What the Signals list is narrowed by, both read from its address: `source` is where a signal's sources
// were published, such as "x" for a post on X, and `type` is the signal's own kind. Either can be set, or
// both. Neither changes which signals the account holds or the order they are in.
export type FeedFilter = { source?: string; type?: string };
// One choice in either: its key in the address, its words, and how many signals it would list with the
// other choice as it stands.
export type FeedOption = { key: string; label: string; count: number };
// What a signal's row says of the posts on X it rests on (signalPost in createModel).
export type SignalPost = { key: string; count: number; label: string; by?: string; excerpt?: string };
// The most of a post's words a row quotes.
const POST_EXCERPT = 120;
// Where a signal's sources were published, in the order the filter offers them. A post on X leads: it is
// the one a rep most often wants picked out.
const feedSources: [string, string][] = [
  ['x', 'Posts on X'],
  ['linkedin', 'LinkedIn'],
  ['github', 'GitHub'],
  ['company', 'Company pages'],
  ['press', 'Press'],
  ['talk', 'Talks'],
  ['doc', 'Other sources'],
];
// A signal's type as the address carries it: "Public ask" is public-ask.
export const kindKey = (kind: string) =>
  String(kind ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
export const sheetLayers = ['signal', 'person', 'evidence'] as const;
export function sheetStack(state: SheetState) {
  const open = sheetLayers.filter((name) => state[name]);
  const top = open[open.length - 1];
  const under = open[open.length - 2];
  const below: SheetState = {};
  for (const name of open.slice(0, -1)) below[name] = state[name];
  return { top, under, below };
}
// Built on the server and handed to the search dialog, so the account's data itself stays out of the browser bundle.
// Only text the result row can show is searchable, so every match can be seen and highlighted.
// Everything with a record of its own is here: signals, people, posts, every tool observed whether or not it
// is confirmed, the workflows they run in, and the vendor references. So is every source the account
// holds, by the passage it is cited for: a result there is evidence to open, not a record of its own.
// lib/search.ts orders the matches.
export type SearchEntry = {
  scope: string;
  key: string;
  title: string;
  details: string[];
  // Text the row shows only where it holds the search (lib/search.ts).
  more?: string[];
  meta?: string;
  tag?: string;
  tone?: string;
  // The address of a portrait.
  photo?: string;
  initials?: string;
  href?: string;
  source?: string;
};
// One agentic tool as the tab and the overview list it: once, whatever number of teams and people it was
// seen at. `records` are its observations, each a record with an address of its own, the one known most
// firmly first. `key` is the one its tile opens. `signal` is how firmly the product is known anywhere, and
// `where` the teams or people that is known of. `category` is the card it is listed in.
export type ToolProduct = { key: string; name: string; records: string[]; signal: string; where?: string; category: string };
// A chart for an account with no reporting lines: people in rows by group and band, with nothing connecting
// them. `person` is set on a card for someone in the account's people, whose inspector the card opens.
export type TierCard = { id: string; name: string; title: string; photo?: string; tag?: string; person?: string };
export type TierBand = { label: string; cards: TierCard[] };
// A group's name says what puts people in it, such as a department or a confirmed place on the staff.
export type TierGroup = { name: string; count: number; bands: TierBand[] };
// The reporting lines a provider states for an account researched from a domain, as a tree to draw. A card
// is one position on the provider's chart. `kids` are the positions that report to it, in the order they
// are drawn, and nothing but the provider's own statement puts one there. `person` is set, as on any card,
// for someone in the account's people. `vacant` marks a position the provider lists with nobody named in it.
export type TreeCard = TierCard & { kids: string[]; vacant?: boolean };
export type ReportingTree = {
  // Every position that hangs from a top, by id.
  nodes: Record<string, TreeCard>;
  // The head of each tree, the largest first. `outline` draws one as an indented list: a top with more
  // branches than fit side by side, or more levels than read well as columns.
  roots: { id: string; outline: boolean }[];
  // Positions on the provider's chart that no line reaches or leaves.
  loose: TierCard[];
  // Positions on the chart in all, and how many of them are in the buying group.
  count: number;
  inGroup: number;
  // People of the account the provider's chart does not name. They are shown without a reporting line.
  unplaced: TierCard[];
  // The positions closed when the chart is first shown, on the overview and on its own tab. A small chart
  // opens whole. A large one opens to its first levels.
  closed: { overview: string[]; full: string[] };
};
export type TierChart = {
  kind: 'tiers';
  // False while the chart is being read or when no provider returned one. `blank` then says which.
  available: boolean;
  blank: string;
  // Set only when the rows are not the whole list: how many are shown of how many the provider counts.
  note?: string;
  // Departments, each its own panel and filter. Otherwise `groups` is one list under `title`.
  grouped: boolean;
  title: string;
  meta?: string;
  groups: TierGroup[];
  // People of the account the chart does not place.
  unplaced: { title: string; cards: TierCard[] };
  // The overview's slice of the chart.
  preview: (TierBand & { more?: { count: number; group: string } })[];
  // The reporting lines a provider states, when one was read. They are drawn as a tree above the rows,
  // and on the overview in place of the slice. The rows stay as they are: the tree moves nobody.
  tree?: ReportingTree;
};
const allScopes: [string, string][] = [
  ['signals', 'Signals'],
  ['people', 'People'],
  ['posts', 'Posts'],
  ['tools', 'Tools'],
  ['workflows', 'Workflows'],
  ['vendors', 'Vendors'],
  ['sources', 'Sources'],
  ['facts', 'Facts'],
];
// The most of one text the search index carries. A post as an account holds it is no longer than this,
// so a post is searched whole, and a page's passage is never what makes the index large.
const SEARCH_TEXT = 1200;
const searchLine = (text: unknown) => (typeof text === 'string' ? text : '').replace(/\s+/g, ' ').trim().slice(0, SEARCH_TEXT);
// A text that runs past one line of the index, as the lines that carry all of it. What a provider
// captured of a job post or a LinkedIn post is several times a line. The first line is the one
// searchLine gives. Each one after starts at a word a little before the last one ended, so words typed
// together are together in one of them wherever a line ends.
const SEARCH_OVERLAP = 120;
function searchLines(text: unknown): string[] {
  const flat = (typeof text === 'string' ? text : '').replace(/\s+/g, ' ').trim();
  const lines: string[] = [];
  for (let from = 0; from < flat.length; ) {
    const to = from + SEARCH_TEXT;
    lines.push(flat.slice(from, to));
    if (to >= flat.length) break;
    const word = flat.lastIndexOf(' ', to - SEARCH_OVERLAP) + 1;
    from = word > from ? word : to - SEARCH_OVERLAP;
  }
  return lines;
}

// ---------------------------------------------------------------- One account
export function createModel(data: Dataset) {
  const account: any = data.account;
  const people: Rec = data.people;
  const evidence: Rec = data.evidence;
  const signals: Rec = data.signals;
  const toolsUsed: Rec = data.toolsUsed;
  const workflows: Rec = data.workflows;
  const vendors: Rec = data.vendorComparisons;
  const runs: Rec = data.runs;
  const buyingGroup: string[] = data.buyingGroup;
  const categories: any[] = data.agenticCategories;
  // What the account's people posted reaches a page in one way: as a source of a signal or of a tool.
  // `heldPosts` is every post the account holds in its author's own words. `posts` are the ones something
  // rests on, which are the only ones a page shows. A post nothing rests on, such as one an earlier run
  // kept for its author's page, is not a signal for having been collected and is on no list. It stays a
  // source the account holds, so an address that named it still opens it, and account search finds it
  // by its words as the source it is (searchIndex). `corpus` are posts a search returned that the
  // account holds in no other way: found by search too, and part of nothing else here.
  const heldPosts: string[] = data.posts;
  const postTool = (k: string) => Object.entries(toolsUsed).find(([, t]) => t.feedbackPost === k || t.evidence.includes(k));
  const posts: string[] = heldPosts.filter((k) => Object.values(signals).some((s) => s.evidence.includes(k)) || Boolean(postTool(k)));
  const corpus: string[] = (data.corpus ?? []).filter((k) => has(evidence, k) && !heldPosts.includes(k));

  // A local refresh replays the saved snapshot as one more run. An account without one has only its own runs.
  const replayRun = data.replayRun;
  const runFor = (k: string) => (k === 'replay' && replayRun ? replayRun : runs[k]);
  const runKeys = (open?: string) => [...(open === 'replay' && replayRun ? ['replay'] : []), ...Object.keys(runs)];
  // An account researched from a domain: what its header, refresh and poller need. The sample has none.
  const live: { domain: string; active: boolean; run: { busy: boolean; failed?: boolean; label: string }; unavailable?: string; version: string; reading: boolean; stateHref: string } | undefined = account.live;
  // A section no research collects for this account, in the words its tab says so with. The tab and the
  // overview's block for it both stay, so every section is where a reader expects it, and each says that
  // in a line.
  const unsupported = (name: string): string | undefined => account.unsupported?.[name];

  // ---------------------------------------------------------------- Addresses
  const base: string = account.base ?? '/' + account.slug;
  // Every address a page links to is built here. A signal is the Signals tab's own record, at
  // /signals/<key>. A post has no record and no list of its own: it opens as a source on the record that
  // rests on it (postHome), at /signals/<signal>?evidence=<key>, or over the Signals list when nothing
  // rests on it. Callers still name the section a record is filed under, `intent` or `posts`.
  function to(section = '', key?: string | null, query: Query = {}): string {
    if (section === 'posts') {
      const home = key ? postHome(key) : undefined;
      return to(home?.section ?? 'signals', home?.key, key ? { ...query, evidence: key } : query);
    }
    const name = section === 'intent' ? 'signals' : section;
    const q = new URLSearchParams();
    for (const [param, value] of Object.entries(query)) if (value) q.set(param, value);
    const path = base + (name ? '/' + name : '') + (key ? '/' + encodeURIComponent(key) : '');
    return path + (q.size ? '?' + q : '');
  }

  // ---------------------------------------------------------------- Sources and dates
  // A page on the account's own site, such as its engineering blog.
  const ownHost = String(account.domain).split('.')[0] + '.';
  function sourceKind(k: string) {
    const s = evidence[k];
    if (s.source.startsWith('X')) return 'x';
    if (s.source.startsWith('LinkedIn')) return 'linkedin';
    if (s.path.startsWith('github.')) return 'github';
    if (s.source === 'Freight Tech Weekly') return 'press';
    if (s.source === 'BuildConf talk') return 'talk';
    if (s.path.startsWith(ownHost)) return 'company';
    return 'doc';
  }
  // Link text names the specific source, such as "Tomás Arrieta on X" or "carrier-sdk #418".
  function sourceName(k: string) {
    const s = evidence[k];
    if (s.label) return s.label;
    if (s.author && (s.source === 'X' || s.source === 'LinkedIn')) return people[s.author].name + ' on ' + s.source;
    return s.source;
  }
  // The page a source was read from, where the record holds its address. The sample's sources are saved
  // snapshots, and a record can be saved without an address that may be made a link. Such a source has
  // only its own record to open: no address is ever made up for it from its path.
  const sourceUrl = (k: string): string | undefined => {
    const url = has(evidence, k) ? evidence[k].url : undefined;
    return typeof url === 'string' && /^https:\/\/\S+$/.test(url) ? url : undefined;
  };
  // Where “Open source” leads for one source: straight to the page it was read from, which opens in a
  // new tab, or, with no such page on record, to the source's own record at `record`, where it always
  // led. A record that rests on several sources opens the first, the one its excerpt quotes, and never
  // another source's page in its place. The rest are listed on the record, each with its own.
  const sourceOpen = (k: string, record: string): { href: string; external: boolean } => {
    const url = sourceUrl(k);
    return url ? { href: url, external: true } : { href: record, external: false };
  };
  // Where the source a signal's row names leads. A post on X opens the post itself, on X, where the record
  // holds its address: a rep who presses a post's name means the post. Every other source opens its own
  // record at `record`, where the row always led, with the passage it is cited for and what else rests
  // on it. So does a post saved without an address. The row's “Open source” tool still opens any
  // source's own page (sourceOpen).
  const rowSource = (k: string, record: string): { href: string; external: boolean } => (sourceKind(k) === 'x' ? sourceOpen(k, record) : { href: record, external: false });
  // The account a post on X is on. Its own address names it (x.com/<account>/status/<id>), and that is
  // the account X shows the post on. An address that names none (x.com/i/status/…), a profile and a
  // saved snapshot fall back to the handle the account holds for the author, and then to none.
  const X_POST = /^x\.com\/([A-Za-z0-9_]{1,15})\/status\/\d+/i;
  function sourceHandle(k: string): string | undefined {
    if (sourceKind(k) !== 'x') return undefined;
    const s = evidence[k];
    const named = X_POST.exec(String(s.path ?? ''))?.[1];
    if (named && named.toLowerCase() !== 'i') return '@' + named;
    return (s.author && has(people, s.author) && people[s.author].handle) || undefined;
  }
  // Where a source was published, as the Source row of a record says it: whether its mark is drawn, and
  // the words beside it. X's mark is its name, so the name is not written again beside it: the row is
  // the mark and the account the post is on. With no account to give there is no mark, and the row is
  // the word alone. Every other source reads as it did, its mark and its name.
  function sourceWhere(k: string): { icon: boolean; text: string } {
    const s = evidence[k];
    if (sourceKind(k) !== 'x') return { icon: true, text: s.source };
    const rest = String(s.source).replace(/^X\b[\s·:-]*/u, '');
    const text = [rest && rest[0].toUpperCase() + rest.slice(1), sourceHandle(k)].filter(Boolean).join(' · ');
    return text ? { icon: true, text } : { icon: false, text: 'X' };
  }
  // Ages count back from the snapshot date. The sample never reads the clock.
  const today = parseDate(account.snapshot).time;
  const daysAgo = (text: string) => Math.round((today - parseDate(text).time) / 864e5);
  function age(text: string) {
    const days = daysAgo(text);
    if (days < 0) return 'in ' + plural(-days, 'day');
    if (days === 0) return shortDate(text);
    if (days < 14) return plural(days, 'day');
    if (days < 63) return Math.floor(days / 7) + ' weeks';
    return Math.floor(days / 30) + ' months';
  }

  // ---------------------------------------------------------------- People and contact
  const reportsOf = (k: string) => Object.keys(people).filter((key) => people[key].manager === k);
  // The address of a person's portrait, or null when there is none and initials are shown.
  const portrait = (k: string): string | null => people[k].photoSrc ?? (people[k].photo ? `/profile-${people[k].photo}.jpg` : null);
  // Work contact is two fields a person: the work email and the work phone. Every count of contact fields, on a
  // profile or across the buying group, counts these two and nothing else.
  const workContact = (k: string): string[] => [people[k].email, people[k].phone];
  const contactFields = () => buyingGroup.flatMap(workContact);
  const contactCount = (k: string) => `${workContact(k).filter(found).length} of ${workContact(k).length} work fields`;
  // The buying-group people the contact progress is still short on: a work email or a work phone is not found.
  const contactGaps = () => buyingGroup.filter((k) => !workContact(k).every(found));
  // Whether a found value was verified. The sample's found values all are. A researched account says so
  // field by field. That is all a field says about its value: nothing is written under it.
  const contactNote = (k: string, field: 'email' | 'phone'): { verified: boolean } => ({ verified: Boolean(people[k].contact ? people[k].contact[field]?.verified : found(people[k][field])) });
  // Whether a lookup for one of the buying group's contact fields is running now. The contact meter moves
  // and is named as work in progress only then. At rest it is a count of what was found.
  const contactBusy = (): boolean => contactFields().includes(LOOKING_UP);
  // Outreach is drafted only from text the account holds for the person, and signed by its rep.
  const hasDraft = (k: string) => Boolean(people[k].draft && account.rep);

  // ---------------------------------------------------------------- Signals
  const signalKeys = () => Object.keys(signals);
  // A deadline's date is when it falls due, and is labelled so. Every other signal shows the date it happened.
  // A signal can say its date is not a due date (`due: false`), as a deadline listed by its source's date does.
  const fallsDue = (k: string) => signals[k].due !== false && (signals[k].kind === 'Deadline' || parseDate(signals[k].date).time > today);
  // A signal can carry the words for its date itself (`when`): a year alone, or that its sources state none.
  const signalWhen = (k: string) => signals[k].when ?? (fallsDue(k) ? 'Due ' : '') + shortDate(signals[k].date);
  // The first signal leads and carries the top tag. An account can say that none of its signals leads
  // (`account.noTopSignal`): a researched account does once every signal it holds has run out of the time
  // it was worth raising for, or been resolved. Then no signal is the top one and all are listed by date.
  const led = () => (account.noTopSignal ? 0 : 1);
  const topKey = () => signalKeys().slice(0, led())[0];
  // A signal with no stated date follows the dated ones.
  const signalTime = (k: string) => (signals[k].undated ? -Infinity : parseDate(signals[k].date).time);
  const otherKeys = () =>
    signalKeys()
      .slice(led())
      .sort((a, b) => signalTime(b) - signalTime(a));
  // The words for a source's date where it carries its own, such as a year alone or "Undated".
  const sourceWhen = (k: string): string | undefined => evidence[k].when;
  // Who to write to and what about, with the signals it rests on. Null when the account holds none.
  // A post it links is drawn as it comes with the suggestion: only one with words and an https address.
  const suggested = (o: any): Suggestion | null => {
    if (!o || !has(people, o.person)) return null;
    const linked: SuggestedPost[] = (Array.isArray(o.posts) ? o.posts : []).filter((post: any) => post && typeof post === 'object' && typeof post.quote === 'string' && post.quote && typeof post.url === 'string' && /^https:\/\/\S+$/.test(post.url));
    return { person: o.person, text: o.text, whyNow: o.whyNow, signals: (o.signals ?? []).filter((key: string) => has(signals, key)), ...(linked.length ? { posts: linked } : {}) };
  };
  const outreach = (): Suggestion | null => suggested(account.outreach);
  // What the overview's Recommended outreach block shows, one at a time and the strongest first: the
  // recommended one, then the others kept beside it, up to five in all. `account.outreach` is the
  // recommended one and always leads. `account.additionalOutreach` lists the others in the same shape and
  // in the order they were ranked. Each is for somebody else: one person has one recommendation, so an
  // entry for a person already shown is passed over, as is one for a person the account does not hold.
  // Each keeps its own note, reason and signals. An account with no list has the one, as every account
  // did before, and nothing is made up to fill the block. When the recommended one is not shown, the
  // others that stand still are, in their order.
  const outreaches = (): Suggestion[] => {
    const shown: Suggestion[] = [];
    const others: unknown[] = Array.isArray(account.additionalOutreach) ? account.additionalOutreach : [];
    for (const o of [outreach(), ...others.map(suggested)]) if (o && !shown.some((held) => held.person === o.person)) shown.push(o);
    return shown.slice(0, OUTREACH_MOST);
  };
  const relatedSignals = (k: string) =>
    signalKeys().filter((o) => o !== k && signals[o].evidence.some((key: string) => signals[k].evidence.includes(key)));
  // The order signals appear in on the overview, on Intent and in the inspector's stepper: the strongest, then
  // the rest with the latest date first.
  const intentKeys = () => signalKeys().slice(0, led()).concat(otherKeys());

  // ---------------------------------------------------------------- Posts
  // Where a post is read: on the first signal that rests on it, in the tab's order, and failing that on
  // the tool that does. One nothing rests on has no such place.
  const postHome = (k: string): { section: 'signals' | 'tools'; key: string } | undefined => {
    const signal = intentKeys().find((key) => signals[key].evidence.includes(k));
    if (signal) return { section: 'signals', key: signal };
    const tool = postTool(k);
    return tool ? { section: 'tools', key: tool[0] } : undefined;
  };
  // The signals a person's own record lists: the ones about them and the ones that rest on something they
  // wrote or said, in the tab's order. What a person posted is read here, on the signal it supports.
  const personSignals = (k: string): string[] =>
    intentKeys().filter((key) => signals[key].person === k || (signals[key].people ?? []).includes(k) || signals[key].evidence.some((source: string) => evidence[source].author === k));

  // ---------------------------------------------------------------- The Signals feed
  // One list, in the tab's order, that a reader narrows by where a signal's sources were published and by
  // its type. A signal is listed once, whatever number of sources it rests on, and it is listed under
  // every place one of them was published: a deadline the engineering blog states and the CTO posted
  // about on X is among the posts on X as well as among the company's pages. Nothing is listed for a
  // post alone. The posts here are the ones a signal rests on, which is what makes a post one to act on.
  //
  // Where each of a signal's sources was published, once each, in the order the signal cites them.
  const signalSources = (k: string): string[] => [...new Set<string>((signals[k].evidence as string[]).map(sourceKind))];
  // The source a row leads with: the first one, which the signal's excerpt quotes. In a list narrowed to
  // one place it is the first source published there, so the row names, and its “Open source” opens,
  // the post the reader asked for and not the page beside it.
  const signalLead = (k: string, source?: string): string => (source && (signals[k].evidence as string[]).find((key) => sourceKind(key) === source)) || signals[k].evidence[0];
  // The sources a row marks beside the one it leads with: the first published at each other place.
  const signalAlso = (k: string, source?: string): string[] => {
    const lead = signalLead(k, source);
    return signalSources(k)
      .filter((kind) => kind !== sourceKind(lead))
      .map((kind) => (signals[k].evidence as string[]).find((key) => sourceKind(key) === kind)!);
  };
  // What an address asks the list to be narrowed by, kept only where the account holds a signal for it.
  // Anything else falls back to the whole list, as an unknown filter does on People.
  const feedFilter = (query: { source?: string | null; type?: string | null } = {}): FeedFilter => {
    const filter: FeedFilter = {};
    if (query.source && signalKeys().some((k) => signalSources(k).includes(query.source!))) filter.source = query.source;
    if (query.type && signalKeys().some((k) => kindKey(signals[k].kind) === query.type)) filter.type = query.type;
    return filter;
  };
  const inFeed = (k: string, filter: FeedFilter) => (!filter.source || signalSources(k).includes(filter.source)) && (!filter.type || kindKey(signals[k].kind) === filter.type);
  const feedKeys = (filter: FeedFilter = {}): string[] => intentKeys().filter((k) => inFeed(k, filter));
  // The choices the filter offers: every place and every type the account holds a signal for, each with
  // how many signals it lists as the other choice stands. `all` is the list with that choice cleared.
  const feedOptions = (filter: FeedFilter = {}): { sources: FeedOption[]; types: FeedOption[]; all: { sources: number; types: number } } => {
    const byType = feedKeys(filter.type ? { type: filter.type } : {}),
      bySource = feedKeys(filter.source ? { source: filter.source } : {});
    const kinds = new Map<string, string>();
    for (const k of intentKeys()) if (!kinds.has(kindKey(signals[k].kind))) kinds.set(kindKey(signals[k].kind), signals[k].kind);
    return {
      sources: feedSources.filter(([key]) => signalKeys().some((k) => signalSources(k).includes(key))).map(([key, label]) => ({ key, label, count: byType.filter((k) => signalSources(k).includes(key)).length })),
      types: [...kinds].map(([key, label]) => ({ key, label, count: bySource.filter((k) => kindKey(signals[k].kind) === key).length })),
      all: { sources: byType.length, types: bySource.length },
    };
  };
  // What the address of a narrowed list carries, for every link that stays inside it.
  const feedKeep = (filter: FeedFilter = {}): Record<string, string> => ({ ...(filter.source ? { source: filter.source } : {}), ...(filter.type ? { type: filter.type } : {}) });
  // The posts on X a signal rests on, as its row says it: one line, however many posts there are. `key` is
  // the first of them, which the line opens. `label` counts them, `by` names who wrote them, and `excerpt`
  // is the first post's own opening words, cut short. The excerpt is left out when the signal's title
  // already says the same words, since it would only repeat the line above it. A source on X that is not
  // a post, such as a profile, is not one of these. Nothing here adds a signal: a finding with four posts
  // is one signal with one such line.
  const isPost = (key: string) => sourceKind(key) === 'x' && /\/status\//.test(String(evidence[key].path ?? ''));
  const said = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const signalPost = (k: string): SignalPost | undefined => {
    const keys = (signals[k].evidence as string[]).filter(isPost);
    if (!keys.length) return undefined;
    const writer = (key: string): string | undefined => {
      const s = evidence[key];
      return (s.author && has(people, s.author) ? people[s.author].name : undefined) ?? (typeof s.byline === 'string' ? s.byline.split(',')[0].trim() || undefined : undefined) ?? sourceHandle(key);
    };
    const writers = [...new Set(keys.map(writer).filter((name): name is string => Boolean(name)))];
    const words = String(evidence[keys[0]].quote ?? '')
      .split('\n')[0]
      .replace(/\s+/g, ' ')
      .trim();
    const short = words.length > POST_EXCERPT ? words.slice(0, POST_EXCERPT).replace(/\s+\S*$/, '') + '…' : words;
    return {
      key: keys[0],
      count: keys.length,
      label: keys.length === 1 ? 'X post' : keys.length + ' X posts',
      ...(writers.length ? { by: writers[0] + (writers.length > 1 ? ' +' + (writers.length - 1) : '') } : {}),
      ...(words && !said(signals[k].title).includes(said(words)) ? { excerpt: short } : {}),
    };
  };
  // Who a draft written from one signal is to, where the record says: the person the signal is about, who
  // is on the account and is the one its row names as its owner. A signal about a team, or about people
  // the account does not hold, has no such person. Nobody is stood in for them here: not the person the
  // account recommends, and not its first contact.
  const signalRecipient = (k: string): string | undefined => (has(people, signals[k].person) ? signals[k].person : undefined);
  // The people a rep may choose from when the record names nobody for a signal: everyone the account
  // holds, the buying group first, in its order. The choice is the rep's and is said to be theirs. A
  // signal with a person of its own offers no choice, and an account with nobody has no one to offer.
  const signalChoices = (k: string): string[] => (signalRecipient(k) ? [] : [...buyingGroup, ...Object.keys(people).filter((key) => !buyingGroup.includes(key))]);

  // ---------------------------------------------------------------- Filters and tools
  const filters: Record<string, Record<string, [string, (k: string) => boolean]>> = {
    people: {
      buying: ['Buying group', (k) => buyingGroup.includes(k)],
      // Where the contact progress leads: the buying group with a work email or phone still to find.
      gaps: ['Buying group contact gaps', (k) => contactGaps().includes(k)],
      missing: ['Missing contact', (k) => !found(people[k].email) && !found(people[k].phone)],
      // Offered only where posts are collected. It finds the people a signal or a tool quotes from X.
      ...(unsupported('posts') ? {} : { x: ['Posts on X', (k: string) => posts.some((key) => evidence[key].author === k && sourceKind(key) === 'x')] as [string, (k: string) => boolean] }),
    },
    org: {
      buying: ['Buying group', (k) => buyingGroup.includes(k)],
    },
  };

  // ---------------------------------------------------------------- Org chart
  // An account whose reporting lines are known has a chart that reads top-down: each manager, then their
  // identified reports. People with no confirmed reporting line are not on it, so they follow in the order
  // the account lists them. The inspector steps through people in this order.
  // A researched account has no reporting lines. Its chart is rows of people by department and tier
  // (`account.org.kind === 'tiers'`), which components/records.tsx draws without connecting anyone.
  const orgRoot = (): string | undefined => account.org?.root ?? Object.keys(people).find((k) => !people[k].manager && reportsOf(k).length > 0);
  function orgPlaced(): string[] {
    const root = orgRoot();
    const walk = (k: string): string[] => [k, ...reportsOf(k).flatMap(walk)];
    return root ? walk(root) : [];
  }
  const orgLoose = () => Object.keys(people).filter((k) => !orgPlaced().includes(k));
  const orgKeys = (filter = '') => [...orgPlaced(), ...orgLoose()].filter((k) => !filter || filters.org[filter][1](k));
  // The brief that names the open seat is also the source for every reporting line on the chart.
  const orgSource: string | undefined = account.openSeat?.evidence;

  // ---------------------------------------------------------------- Enrichment
  // Contact lookups still to settle, by person: the ones running now and the ones waiting. `activeLookups`
  // is only the ones running now, which are the fields a page shows as busy.
  const lookupsIn = (states: string[]): [string, string[]][] =>
    Object.keys(people)
      .map((k): [string, string[]] => [
        k,
        [
          ['Email', people[k].email],
          ['Phone', people[k].phone],
        ]
          .filter(([, value]) => states.includes(value))
          .map(([label]) => label),
      ])
      .filter(([, fields]) => fields.length > 0);
  const pendingLookups = () => lookupsIn([LOOKING_UP, PENDING]);
  const activeLookups = () => lookupsIn([LOOKING_UP]);
  const matchPeople = (term: string, filter: string) => {
    const needle = term.toLowerCase().trim();
    return Object.keys(people).filter(
      (k) =>
        (!filter || filters.people[filter][1](k)) &&
        [people[k].name, people[k].title, people[k].role, people[k].team].join(' ').toLowerCase().includes(needle),
    );
  };
  const toolOrder = () => account.summary.tools.map(([key]: [string]) => key);
  const rank = (key: string) => (toolOrder().includes(key) ? toolOrder().indexOf(key) : toolOrder().length);
  const confirmedTools = () =>
    Object.entries(toolsUsed)
      .filter(([, t]) => categories.some((c) => c.name === t.category))
      .sort(([a], [b]) => rank(a) - rank(b));
  // Tools seen at the account that no research category confirms, such as a key name in a CI workflow.
  const unverifiedTools = () => Object.entries(toolsUsed).filter(([, t]) => !categories.some((c) => c.name === t.category));
  const inCategory = (name: string) => categories.some((c) => c.name === name);
  // Every record in the order the tab lists tools in. An account's own order comes first, and the rest keep
  // the order they were saved in, which for a researched account is the one known most firmly first.
  const listedTools = () => Object.entries(toolsUsed).sort(([a], [b]) => rank(a) - rank(b));
  // Two records are the same product when they carry the same name, whatever its case and spacing. A
  // product with another name is another product, however alike the two names are.
  const toolName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');
  const sameTool = (a: string, b: string) => toolName(a) === toolName(b);
  const placed = (t: Rec) => Boolean(t.location) && t.location !== 'Not stated';
  // The tab and the overview list a product once, however many teams and people it was seen at. Each of
  // those is still a record of its own, an observation, and the product's record lists them all.
  // `match` narrows the list to the products with an observation that passes it, and each then opens on
  // the first that does. What a tile says is about the whole product either way.
  function toolProducts(match: (t: Rec) => boolean = () => true): ToolProduct[] {
    const byName = new Map<string, [string, Rec][]>();
    for (const entry of listedTools()) byName.set(toolName(entry[1].name), [...(byName.get(toolName(entry[1].name)) ?? []), entry]);
    return [...byName.values()].flatMap((group) => {
      const open = group.find(([, t]) => match(t));
      if (!open) return [];
      const lead = group[0][1];
      // How firmly the product is known is said of the teams or people it is known that firmly of, never
      // of the company: the one place by name, or how many there are. A product seen once says what its
      // one record says.
      const firmest = group.filter(([, t]) => t.signal === lead.signal && placed(t));
      const people = firmest.filter(([, t]) => t.personal).length,
        teams = firmest.length - people;
      const where =
        group.length < 2 || !firmest.length
          ? undefined
          : firmest.length === 1
            ? (firmest[0][1].location as string)
            : [teams && plural(teams, 'team'), people && (people === 1 ? '1 person' : people + ' people')].filter(Boolean).join(', ');
      // Its card is the research category most of its observations name, the earlier one on a tie. A
      // product none of them files under a research category keeps its own, and is listed as unverified.
      const votes = group.map(([, t]) => t.category as string).filter(inCategory);
      const count = (name: string) => votes.filter((vote) => vote === name).length;
      const category: string = [...votes].sort((a, b) => count(b) - count(a))[0] ?? lead.category;
      return [{ key: open[0], name: lead.name, records: group.map(([key]) => key), signal: lead.signal, where, category }];
    });
  }
  // One card per research category, plus products outside them and vendor lookups when searching.
  function toolResults(term: string) {
    const needle = term.trim().toLowerCase();
    const found = toolProducts((t) => [t.name, t.location, t.team, t.category, t.mode, t.status].join(' ').toLowerCase().includes(needle));
    const cards = categories.flatMap(({ name, checked = [] }) => {
      const findings = found.filter((tool) => tool.category === name);
      const known = name.toLowerCase().includes(needle);
      const checkedVendors = checked.filter((key: string) => known || vendors[key].name.toLowerCase().includes(needle));
      if (!known && !findings.length && !checkedVendors.length) return [];
      const labels = [...new Set(confirmedTools().filter(([, t]) => t.category === name).map(([, t]) => t.signal))];
      return [{ name, findings, checkedVendors, labels: labels.length ? labels : ['Unknown'] }];
    });
    const loose = found.filter((tool) => !inCategory(tool.category));
    const vendorMatches = needle
      ? Object.entries(vendors).filter(([, v]) => [v.name, v.summary].join(' ').toLowerCase().includes(needle))
      : [];
    return { cards, loose, vendorMatches };
  }
  const coveredCategories = () => categories.filter((c) => confirmedTools().some(([, t]) => t.category === c.name)).length;
  // A tool is shown by its mark, its name and how firmly it is known. Everything else is in its record.
  // The mark is the product's logo, or the first letter of its name (lib/tool-logos.ts).
  const toolMark = (k: string): ToolMark => markFor(toolsUsed[k].name, toolsUsed[k].vendor, toolsUsed[k].productDomain);
  const vendorMark = (k: string): ToolMark => markFor(vendors[k].name);
  // Every observation of the product a record belongs to, in the tab's order, the record itself among them.
  const toolObservations = (k: string): string[] =>
    listedTools()
      .filter(([, t]) => sameTool(t.name, toolsUsed[k].name))
      .map(([key]) => key);
  // Where an observation was made, among the others of its product: the team, or the person whose own use
  // it is. A product seen once has nothing to tell apart, and neither has a record whose sources name no team.
  const toolPlace = (k: string): string | undefined => (toolObservations(k).length > 1 && placed(toolsUsed[k]) ? toolsUsed[k].location : undefined);
  // The overview shows the products a research category confirms, each once, as the tab does.
  const overviewTools = () => toolProducts().filter((tool) => inCategory(tool.category));

  // ---------------------------------------------------------------- Records
  const recordSets = (): Rec => ({
    intent: signals,
    signals,
    people,
    org: people,
    // Every post the account holds has an address to land on, also one no signal or tool rests on.
    posts: Object.fromEntries(heldPosts.map((k) => [k, evidence[k]])),
    activity: { ...runs, ...(replayRun ? { replay: replayRun } : {}) },
    tools: { ...(Object.keys(vendors).length ? { comparisons: true } : {}), ...workflows, ...toolsUsed, ...vendors },
  });
  const hasRecord = (section: string, key: string) => has(recordSets()[section] || {}, key);
  function nameFor(section: string, key: string) {
    switch (section) {
      case 'intent':
      case 'signals':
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

  // ---------------------------------------------------------------- Drafts
  // A draft goes out on a channel that can reach the person: email once a work address is found, LinkedIn until
  // then. Every draft action picks its channel here, so a signal, a post and a profile agree.
  const draftChannel = (k: string) => (found(people[k].email) ? 'email' : 'linkedin');
  function draftOrigin(k: string, from: DraftOrigin = {}): { signal?: string; post?: string } {
    if (has(signals, from.signal) && signals[from.signal!].person === k) return { signal: from.signal! };
    if (from.post && heldPosts.includes(from.post) && evidence[from.post].author === k) return { post: from.post };
    return {};
  }
  const draftHref = (k: string, from: DraftOrigin = {}, channel = draftChannel(k), keep: Query = {}) =>
    to('people', k, { ...keep, draft: channel, ...draftOrigin(k, from) });
  // A post is cited in its author's own words: when, where, then the first paragraph as written.
  function citePost(k: string) {
    const s = evidence[k],
      kind = sourceKind(k);
    const where = kind === 'x' ? 'you posted on X' : kind === 'linkedin' ? 'you posted on LinkedIn' : kind === 'press' ? 'you told ' + s.source : 'you wrote in the ' + s.source;
    return `On ${shortDate(s.date)} ${where}: “${s.quote.split('\n')[0]}”`;
  }
  // What the draft says and the sources it rests on. A signal brings its own subject, opening and question. A
  // post opens on the post itself. Both come from the account's data, as the person's general draft does.
  function draftBasis(k: string, from: DraftOrigin = {}) {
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
  function draftParts(k: string, channel: string, from: DraftOrigin = {}) {
    const first = people[k].name.split(' ')[0],
      { opening, question } = draftBasis(k, from);
    return channel === 'linkedin' ? [`Hi ${first}, ${opening} ${question}`] : [`Hi ${first},`, opening, question, account.rep.name.split(' ')[0]];
  }
  const draftText = (k: string, channel: string, from: DraftOrigin = {}) =>
    (channel === 'email' ? 'Subject: ' + draftBasis(k, from).subject + '\n\n' : '') + draftParts(k, channel, from).join('\n\n');

  // ---------------------------------------------------------------- Overview inspector
  const sheetHref = (state: SheetState) => to('', null, state);
  function sheetLabel(layer: string, key: string) {
    if (layer === 'signal') return signals[key].title;
    if (layer === 'person') return people[key].name;
    return sourceName(key);
  }
  // The overview's address for a post, for an address that still names one. A post is a source: it opens
  // on the signal that rests on it, or on the person or the signal the address already had open. One
  // only a tool rests on opens on that tool, on its tab. One nothing rests on opens as a source alone.
  const postSheetHref = (k: string, under: SheetState = {}) => {
    const home = under.signal || under.person ? undefined : postHome(k);
    return home?.section === 'tools' ? to('tools', home.key, { evidence: k }) : sheetHref({ signal: under.signal ?? home?.key, person: under.person, evidence: k });
  };
  // What else a signal rests on: signals sharing a source, and posts cited beyond its first source.
  const relatedPosts = (k: string) => signals[k].evidence.slice(1).filter((key: string) => posts.includes(key));

  // ---------------------------------------------------------------- Header facts
  // Each fact is a label and a value. A third part is the address the value links to.
  const facts = (): [string, string, string?][] => [['Website', account.domain, account.website], ...account.facts];

  // ---------------------------------------------------------------- Account search
  // Where a source is read: on the signal or the tool that rests on it, then on the workflow or the
  // person whose record cites it, and failing all of those by itself over the overview. Every source
  // has such a place, so a result that is a source always opens the passage it was found by.
  const sourceHref = (k: string): string => {
    if (postHome(k)) return postSheetHref(k);
    const workflow = Object.keys(workflows).find((key) => (workflows[key].evidence ?? []).includes(k));
    if (workflow) return to('tools', workflow, { evidence: k });
    return sheetHref({ person: Object.keys(people).find((key) => (people[key].evidence ?? []).includes(k)), evidence: k });
  };
  // Who a post is by, as its row names them: the person on the account, or for an account that is no
  // person's, such as the company's own, the name its source carries.
  const postedBy = (k: string): string => {
    const s = evidence[k];
    if (has(people, s.author)) return people[s.author].name;
    return (typeof s.byline === 'string' && s.byline.split(',')[0].trim()) || sourceHandle(k) || sourceName(k);
  };
  function searchIndex(): SearchEntry[] {
    const face = (k: string) => ({ photo: portrait(k) ?? undefined, initials: initials(people[k].name) });
    // The whole of a post, where the account holds more of it than the passage it is cited for.
    const whole = (k: string): string[] => {
      // What a provider captured of a job post or a LinkedIn post is carried in full, as the lines past
      // the one the row already shows: beside the passage it is cited for, or after its own first line.
      if (evidence[k].receipt) return searchLines(evidence[k].whole ?? evidence[k].quote).filter((line) => line !== searchLine(evidence[k].quote));
      const text = searchLine(evidence[k].whole);
      return text && text !== searchLine(evidence[k].quote) ? [text] : [];
    };
    const posted = [...heldPosts, ...corpus];
    // A person's profile is found as that person, and a post as a post.
    const elsewhere = new Set<string>([...posted, ...Object.values(people).flatMap((p) => (p.profiles ?? []) as string[])]);
    return [
      ...intentKeys().map((k): SearchEntry => {
        const s = signals[k];
        // What the sources add up to and what they leave open, as the signal's own record says them.
        const reading = [searchLine(s.reading), searchLine(s.gap)].filter(Boolean);
        return {
          scope: 'signals',
          key: k,
          title: s.title,
          details: s.qualifier ? [s.qualifier] : [],
          ...(reading.length ? { more: reading } : {}),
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
          details: [firstSentence(p.short), p.title, p.team].filter(Boolean),
          meta: p.role || undefined,
          ...face(k),
          href: sheetHref({ person: k }),
          source: p.profiles[0] ? sheetHref({ person: k, evidence: p.profiles[0] }) : undefined,
        };
      }),
      // A post is found by its author and its words, and opens where it is read: as a source on the
      // signal, or the tool, that rests on it. One nothing rests on is on no page and is found here all
      // the same, as a source by itself: what somebody wrote can be found by its words whether or not
      // anything was made of it. Finding one makes no signal of it and lists it nowhere else.
      // Enter opens the record of the post. “Open source” opens the post itself where the account
      // holds its address, as it does from a signal's row.
      ...posted.map((k): SearchEntry => {
        const s = evidence[k];
        const author = has(people, s.author) ? (s.author as string) : undefined;
        const by = postedBy(k);
        const record = postSheetHref(k);
        return {
          scope: 'posts',
          key: k,
          title: by,
          details: [searchLine(s.quote)].filter(Boolean),
          ...(whole(k).length ? { more: whole(k) } : {}),
          // A reply answers somebody else, whose words the account does not hold.
          ...(s.reply ? { tag: 'Reply' } : {}),
          meta: age(s.date),
          ...(author ? face(author) : { initials: initials(by) }),
          href: record,
          source: sourceOpen(k, record).href,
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
      // Every other source the account holds: a page, a repository file, a job post, a talk, what the
      // press or a vendor wrote. It is found by the passage it is cited for and by what that passage
      // supports, under the name the pages give it, with where and when it was published. Enter opens
      // it where it is read, and “Open source” the page it was read from. What a provider captured of
      // a job post or a LinkedIn post that nothing cites is one of these too, found by its own words.
      ...Object.keys(evidence)
        .filter((k) => !elsewhere.has(k))
        .map((k): SearchEntry => {
          const s = evidence[k];
          const title = sourceName(k) || String(s.path ?? k);
          const record = sourceHref(k);
          return {
            scope: 'sources',
            key: k,
            title,
            details: [searchLine(s.quote), searchLine(s.context)].filter(Boolean),
            ...(whole(k).length ? { more: whole(k) } : {}),
            meta: [s.source !== title ? s.source : '', sourceWhen(k) ?? s.date].filter(Boolean).join(' · ') || undefined,
            href: record,
            source: sourceOpen(k, record).href,
          };
        }),
      ...(data.search?.entries ?? []),
      ...facts().map(([label, value]): SearchEntry => ({ scope: 'facts', key: label, title: label, details: [value] })),
    ];
  }
  // The scopes the search dialog offers: the kinds of record this account holds, in a fixed order.
  const searchScopes: [string, string][] = (() => {
    const held = new Set(searchIndex().map((entry) => entry.scope));
    const order = [...allScopes.slice(0, -1), ...(data.search?.scopes ?? []), ...allScopes.slice(-1)];
    return order.filter(([scope]) => held.has(scope));
  })();

  return {
    account,
    people,
    evidence,
    signals,
    toolsUsed,
    workflows,
    vendors,
    runs,
    posts,
    heldPosts,
    buyingGroup,
    categories,
    replayRun,
    runFor,
    runKeys,
    live,
    unsupported,
    tabs,
    base,
    to,
    sourceKind,
    sourceName,
    sourceUrl,
    sourceOpen,
    rowSource,
    sourceHandle,
    sourceWhere,
    daysAgo,
    age,
    reportsOf,
    portrait,
    workContact,
    contactFields,
    contactCount,
    contactGaps,
    contactNote,
    contactBusy,
    hasDraft,
    signalKeys,
    fallsDue,
    signalWhen,
    topKey,
    otherKeys,
    sourceWhen,
    outreach,
    outreaches,
    relatedSignals,
    intentKeys,
    postTool,
    postHome,
    personSignals,
    signalSources,
    signalLead,
    signalAlso,
    feedFilter,
    feedKeys,
    feedOptions,
    feedKeep,
    signalPost,
    signalRecipient,
    signalChoices,
    filters,
    orgRoot,
    orgPlaced,
    orgLoose,
    orgKeys,
    orgSource,
    pendingLookups,
    activeLookups,
    matchPeople,
    confirmedTools,
    unverifiedTools,
    toolResults,
    coveredCategories,
    toolMark,
    vendorMark,
    toolProducts,
    toolObservations,
    toolPlace,
    overviewTools,
    hasRecord,
    nameFor,
    draftChannel,
    draftOrigin,
    draftHref,
    draftBasis,
    draftParts,
    draftText,
    sheetHref,
    sheetLabel,
    postSheetHref,
    relatedPosts,
    facts,
    searchIndex,
    searchScopes,
  };
}
export type Model = ReturnType<typeof createModel>;

// ---------------------------------------------------------------- The sample account
// The fictional account at /halden-freight: the design reference, and what the tests in model.test.ts read.
export const sample = createModel({ ...fixture });
export const movedSignals: Rec = fixture.movedSignals;
// The first preview used index.html and org-chart.html with query strings. Those bookmarks still land.
const sections: Rec = { overview: '', footprint: 'tools', intent: 'intent', people: 'people', posts: 'posts', activity: 'activity' };
export function legacyPath(params: URLSearchParams, chart = false) {
  const slug = params.get('account') || sample.account.slug;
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
