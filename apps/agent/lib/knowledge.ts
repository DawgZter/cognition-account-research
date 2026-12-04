// The Cognition knowledge that moves between deployments: what Cognition's own pages have changed about
// the Devin products, how Cognition positions them, and the customer use cases it shows.
//
// The knowledge has two layers, and they never mix:
//
//   The baseline is the cognition-* skills under agent/skills. They are committed, dated by their
//     `snapshot`, and change only when a person edits them and deploys. Nothing here writes to them, so a
//     checkout with an empty store reads exactly what the repository holds.
//
//   The updates are what Cognition's own pages have said since. Once a day a schedule asks the
//     `knowledge` specialist to check (agent/schedules, agent/subagents/knowledge). It compares a fixed
//     list of pages with their last reading and publishes a change through the operations below.
//
// currentKnowledge() is the one way in for everything that uses the knowledge. An agent reaches it as the
// `cognition_knowledge` tool.
//
// Four rules hold in code, whatever a model writes:
//
//   First party only.  A page is read, and a source is cited, only on Cognition's own sites. An address
//     anywhere else is refused before it is asked for, and so is one that redirects away from them.
//
//   Quoted, then published.  An update is saved only with a passage this server read on the page it
//     cites. A paraphrase, or a page that cannot be read, publishes nothing.
//
//   A failure loses nothing that was valid.  A page that cannot be read, or comes back as an error page,
//     keeps its last reading. A check that never finishes leaves the readings where they were, so what it
//     saw is found again. Published updates are removed by nothing here.
//
//   No change costs nothing to read.  When no watched page differs from its last reading, the check
//     records that and closes itself, and hands the model no page text at all.
//
// Two more hold about how a check is recorded:
//
//   A failed check is never a day without change.  “unchanged” means every watched page was read and none
//     differed. A check that read only some of them is “incomplete”, and one that read none is “failed”.
//     Each is recorded, reported and served under its own name.
//
//   One complete check a day.  Once a check has read every page on a day, a later trigger that day reads
//     nothing and is recorded on that check. A failed or incomplete check does not count, so it is tried
//     again by the next trigger.
import { randomUUID } from 'node:crypto';
import { canonicalUrl, holdsPassage, publicUrl, publisherOf, sourceDate, wordsOf, type PageReader } from './signals.ts';
import { now, readDocument, updateDocument } from './store.ts';

// ---------------------------------------------------------------- Words
const clean = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const failure = (error: unknown) => String((error as Error)?.message ?? error).replace(/\s+/g, ' ').slice(0, 240);
const rethrowAbort = (error: unknown) => {
  if ((error as Error)?.name === 'AbortError') throw error;
};
const slug = (value: string) => value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const number = (name: string, fallback: number, env: NodeJS.ProcessEnv = process.env) => {
  const value = Number(env[name]);
  return env[name] !== undefined && env[name] !== '' && Number.isInteger(value) && value >= 0 ? value : fallback;
};

// ---------------------------------------------------------------- The baseline
// What an update can be about, and the skill whose text it stands beside. A reader that holds the skill
// and an update on the same point follows the update.
export const TOPICS = ['product', 'positioning', 'use_case'] as const;
export type Topic = (typeof TOPICS)[number];
export const CHANGES = ['new', 'changed', 'retired'] as const;
export type Change = (typeof CHANGES)[number];
// The date is the `snapshot` those skills carry (test/knowledge.test.mjs holds the two together). When a
// person rewrites the skills from Cognition's pages, they move both dates forward, and every update
// confirmed before the new date drops out of what is current: the skills now say it themselves.
export const BASELINE = {
  snapshot: '2026-12-08',
  skills: { product: 'cognition-products', positioning: 'cognition-messaging', use_case: 'cognition-proof' },
} as const satisfies { snapshot: string; skills: Record<Topic, string> };

// ---------------------------------------------------------------- The day
// When the check runs: 07:00 in Sydney every day, before the working day there, in summer and in winter.
// agent/schedules/cognition-knowledge.md carries the same two values, and a test holds them together.
// The same timezone decides which day a check belongs to, so “already checked today” means the Sydney day.
export const SCHEDULE = { cron: '0 7 * * *', timezone: 'Australia/Sydney' } as const;
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: SCHEDULE.timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
// The day a moment falls on where the schedule runs, as YYYY-MM-DD.
export const knowledgeDay = (at: string | number | Date = Date.now()) => DAY.format(new Date(at));

// ---------------------------------------------------------------- Cognition's own pages
const FIRST_PARTY =['cognition.com', 'cognition.ai', 'devin.ai'] as const;
export type FirstPartyUrl = { ok: true; url: URL } | { ok: false; error: string };
// Whether an address is a public https page on one of Cognition's own sites or their subdomains
// (docs.devin.ai, trust.cognition.ai). Nothing else is read or cited by the knowledge check.
export function firstPartyUrl(input: unknown): FirstPartyUrl {
  const checked = publicUrl(input);
  if (!checked.ok) return checked;
  const host = checked.url.hostname.toLowerCase();
  if (!FIRST_PARTY.some((site) => host === site || host.endsWith('.' + site)))
    return { ok: false, error: `“${host}” is not one of Cognition’s own sites. Only pages on ${FIRST_PARTY.join(', ')} and their subdomains are read and cited here.` };
  return checked;
}
// The pages compared every day. Each is listed in the cognition-sources skill. `feed` marks a page that
// lists dated entries, newest first: on its first reading the top of it is handed over, so an entry dated
// after the baseline is not missed while there is no earlier reading to compare with.
export type Watched = { id: string; url: string; covers: string; feed?: boolean };
export const WATCHED: readonly Watched[] = [
  { id: 'release-notes', url: 'https://docs.devin.ai/release-notes/overview', covers: 'Product changes, renames and plan availability, as the release notes date them.', feed: true },
  { id: 'devin-blog', url: 'https://devin.ai/blog', covers: 'Launch posts and customer posts on devin.ai.', feed: true },
  { id: 'cognition-blog', url: 'https://cognition.ai/blog', covers: 'Product and company posts on Cognition’s own blog.', feed: true },
  { id: 'devin-home', url: 'https://devin.ai', covers: 'The line Cognition leads with and the product surfaces it names.' },
  { id: 'pricing', url: 'https://devin.ai/pricing', covers: 'Plans and list prices.' },
  { id: 'customers', url: 'https://devin.ai/customers/', covers: 'Customer stories: the use cases that have a named customer.' },
];

// ---------------------------------------------------------------- The record
// Two documents in the store (lib/store.ts, shared documents). The first is what readers are served. The
// second is the check's own working state, which no reader ever loads.
export const KNOWLEDGE_DOCS = { updates: 'knowledge/cognition', watch: 'knowledge/cognition-watch' } as const;
const SCHEMA = 1;
const UPDATES_KEPT = 200;
const CHECKS_KEPT = 30;

export type KnowledgeSource = { url: string; canonical: string; title?: string; publisher: string; date?: string; passage: string; readAt: string };
export type KnowledgeUpdate = {
  id: string;
  topic: Topic;
  change: Change;
  title: string;
  // The fact as it now stands, in one or two sentences. `supersedes` is what it replaces, in words.
  statement: string;
  supersedes?: string;
  // When the change took effect or was announced, as a source states it.
  date?: string;
  sources: KnowledgeSource[];
  publishedAt: string;
  // The last check that read its sources again and found the passage still there.
  confirmedAt: string;
  checkId: string;
};
// How one check ended. `unresolved` is what a page showed that no passage states, kept for a person to
// look at. It is never served to a reader as knowledge.
export type CheckRecord = {
  id: string;
  at: string;
  finishedAt: string;
  //   unchanged          every watched page was read and none differed from its last reading
  //   published          at least one update was published
  //   nothing_supported  pages differed, and nothing in them was a change a passage states
  //   incomplete         some pages could not be read, and none of the others differed
  //   failed             no watched page could be read
  //   abandoned          opened and never finished. Its readings were not kept
  // `failed` below lists the pages that could not be read, whatever the status.
  status: 'unchanged' | 'published' | 'nothing_supported' | 'incomplete' | 'failed' | 'abandoned';
  // The day it belongs to where the schedule runs. Absent on records written before days were kept.
  day?: string;
  changed: string[];
  failed: { source: string; error: string }[];
  published: string[];
  // When a later trigger asked for a check that this one had already done or was doing, and read nothing.
  repeats?: string[];
  unresolved?: string[];
  note?: string;
};
// A check that read every watched page and was finished. Only such a check stands for its day.
const complete = (record: CheckRecord) => (record.status === 'unchanged' || record.status === 'published' || record.status === 'nothing_supported') && !(record.failed ?? []).length;
// A check that read at least one page. The others say nothing about whether Cognition's pages changed.
const readSomething = (record: CheckRecord) => record.status !== 'failed' && record.status !== 'abandoned';
const REPEATS_KEPT = 10;
type UpdatesDoc = { schema: number; updates: KnowledgeUpdate[]; checks: CheckRecord[] };

// One reading of a watched page: its lines, each kept once. `capped` says the page was longer than what
// is kept, so a line missing from the end is not a line removed.
type Snapshot = { url: string; lines: string[]; capped: boolean; readAt: string; changedAt?: string };
export type SourceResult = {
  id: string;
  url: string;
  covers: string;
  status: 'unchanged' | 'changed' | 'first_read' | 'failed';
  added?: string[];
  removed?: string[];
  text?: string;
  note?: string;
  error?: string;
};
// A check under way. `next` holds the new readings of the pages that differed. They replace the saved
// readings only when the check is finished. `by` names the session that opened it, so a second trigger
// that arrives while it is being worked leaves it alone.
type OpenCheck = { id: string; at: string; day: string; by?: string; results: SourceResult[]; next: Record<string, Snapshot>; reads: number; published: string[]; repeats?: string[] };
type WatchDoc = { schema: number; sources: Record<string, Snapshot>; check?: OpenCheck };

const updatesOf = (doc: UpdatesDoc | null): UpdatesDoc => (doc && doc.schema === SCHEMA ? doc : { schema: SCHEMA, updates: [], checks: [] });
const watchOf = (doc: WatchDoc | null): WatchDoc => (doc && doc.schema === SCHEMA ? doc : { schema: SCHEMA, sources: {} });

// ---------------------------------------------------------------- Reading
// How a page is fetched. The tools hand in Eve's own checked fetch (lib/page-reader.ts). Tests hand in a
// stand-in. This module asks no host itself. `by` is the session that asks for a check, when the caller
// has one. `day` is the day the check belongs to: left out everywhere but in tests, where it stands in for
// the calendar.
export type KnowledgeDeps = { read: PageReader; by?: string; day?: string };
type Page = { text: string; truncated: boolean; title?: string };

// A check that is not finished within this time is taken as stopped.
const OPEN_MS = 60 * 60_000;
// Page reads a check may make beyond the watched pages: the posts a changed page points to, and the
// sources of an update read again on a server that did not read them first.
export const knowledgeReadAllowance = (env: NodeJS.ProcessEnv = process.env) => number('KNOWLEDGE_MAX_SOURCE_READS', 20, env);
const LINE_CAP = 400;
const PAGE_CAP = 40_000;
const DELTA_CAP = 6_000;
const FEED_HEAD = 6_000;
// Fewer lines than this is not a page. And a page that returns less than half the lines of its last
// reading is read as an error page served in its place: the fetch hands back the body of a failed
// response as if it were the page.
const MIN_LINES = 3;
const SHRINK_FROM = 8;

// A page as the lines a reader would see, each once, in order. Lines are compared by their words alone,
// so markup, spacing and punctuation that change between two fetches are not a change.
function linesOf(text: string) {
  const seen = new Set<string>();
  const lines: string[] = [];
  let size = 0;
  let capped = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = clean(raw).slice(0, LINE_CAP);
    const key = wordsOf(line);
    if (!key || seen.has(key)) continue;
    if (size + line.length > PAGE_CAP) {
      capped = true;
      break;
    }
    seen.add(key);
    lines.push(line);
    size += line.length;
  }
  return { lines, capped };
}
const keysOf = (lines: string[]) => new Set(lines.map((line) => wordsOf(line)));
const within = (lines: string[], cap = DELTA_CAP) => {
  const kept: string[] = [];
  let size = 0;
  for (const line of lines) {
    if (size + line.length > cap) break;
    kept.push(line);
    size += line.length;
  }
  return kept;
};

// Pages read in a check, kept on the server that read them, so quoting a page that was just read costs nothing.
const pages = new Map<string, { at: number; page: Page }>();
const KEPT_MS = 20 * 60_000;
// Takes one read from the open check's allowance, or says none is left.
async function reserve(checkId: string) {
  const max = knowledgeReadAllowance();
  const out = { granted: false };
  await updateDocument<WatchDoc>(KNOWLEDGE_DOCS.watch, (doc) => {
    out.granted = false;
    if (!doc?.check || doc.check.id !== checkId || doc.check.reads >= max) return false;
    doc.check.reads += 1;
    out.granted = true;
    return doc;
  });
  return out.granted;
}
async function readPage(checkId: string, url: URL, deps: KnowledgeDeps, counted = true): Promise<Page> {
  const key = checkId + ' ' + canonicalUrl(url);
  const kept = pages.get(key);
  if (kept && Date.now() - kept.at < KEPT_MS) return kept.page;
  if (counted && !(await reserve(checkId))) throw new Error(`This check allows ${knowledgeReadAllowance()} page reads beyond the watched pages and has used them.`);
  const read = await deps.read(url.origin + url.pathname + url.search);
  // The reader follows redirects. Where one ends has to be Cognition's own site too.
  if (read.url && !firstPartyUrl(read.url).ok) throw new Error('The address led away from Cognition’s own sites, so the page was not taken.');
  const text = typeof read.content === 'string' ? read.content : '';
  if (!clean(text)) throw new Error('The page returned no text.');
  const page: Page = { text, truncated: Boolean(read.truncated), title: clean(text.match(/^#\s+(.+)$/m)?.[1]).slice(0, 160) || undefined };
  for (const [name, entry] of pages) if (Date.now() - entry.at > KEPT_MS || pages.size > 100) pages.delete(name);
  pages.set(key, { at: Date.now(), page });
  return page;
}
async function openCheck(): Promise<OpenCheck> {
  const check = watchOf(await readDocument<WatchDoc>(KNOWLEDGE_DOCS.watch)).check;
  if (!check || Date.now() - Date.parse(check.at) >= OPEN_MS)
    throw new Error('No knowledge check is open. check_cognition_sources opens one when a watched page has changed, and a check left open for an hour is closed.');
  return check;
}

// ---------------------------------------------------------------- The check
const needsReading = (result: SourceResult) => result.status === 'changed' || (result.status === 'first_read' && Boolean(result.text));
// One watched page against its last reading. A new reading goes into the check, not into the record.
async function compare(source: Watched, before: Snapshot | undefined, check: OpenCheck, deps: KnowledgeDeps): Promise<SourceResult> {
  const base = { id: source.id, url: source.url, covers: source.covers };
  try {
    const page = await readPage(check.id, new URL(source.url), deps, false);
    const { lines, capped } = linesOf(page.text);
    if (lines.length < MIN_LINES) throw new Error('The page returned almost no text, so it is not taken as a reading of the source.');
    if (before && before.lines.length >= SHRINK_FROM && lines.length * 2 < before.lines.length)
      throw new Error(`The page returned ${lines.length} lines where its last reading had ${before.lines.length}. That reads as an error page, so the last reading is kept.`);
    const cut = capped || page.truncated;
    if (!before) {
      check.next[source.id] = { url: source.url, lines, capped: cut, readAt: check.at };
      return source.feed
        ? { ...base, status: 'first_read', text: page.text.slice(0, FEED_HEAD), note: `First reading of this page, kept as the starting point. It lists its entries newest first: only an entry the page dates after ${BASELINE.snapshot} is news.` }
        : { ...base, status: 'first_read', note: 'First reading of this page, kept as the starting point. Changes are reported from the next check on.' };
    }
    const had = keysOf(before.lines);
    const has = keysOf(lines);
    const added = lines.filter((line) => !had.has(wordsOf(line)));
    // A page that is cut short loses lines off its end whenever something is added above them.
    const removed = before.capped || cut ? [] : before.lines.filter((line) => !has.has(wordsOf(line)));
    if (!added.length && !removed.length) return { ...base, status: 'unchanged' };
    check.next[source.id] = { url: source.url, lines, capped: cut, readAt: check.at, changedAt: check.at };
    const shown = { added: within(added), removed: within(removed) };
    const hidden = added.length - shown.added.length + (removed.length - shown.removed.length);
    const notes = [
      hidden ? `${hidden} more changed lines are not shown. Read the page with read_cognition_source for the rest.` : '',
      cut ? 'Only the first part of this page is compared, so lines that left it are not listed.' : '',
    ].filter(Boolean);
    return { ...base, status: 'changed', added: shown.added, removed: shown.removed, ...(notes.length ? { note: notes.join(' ') } : {}) };
  } catch (error) {
    rethrowAbort(error);
    return { ...base, status: 'failed', error: failure(error) };
  }
}
// The readings a finished check leaves behind: the new one for a page that differed, the old one with
// today's date for a page that did not, and the old one untouched for a page that could not be read.
function commit(sources: Record<string, Snapshot>, check: OpenCheck) {
  const next = { ...sources };
  for (const result of check.results) {
    const fresh = check.next[result.id];
    if (fresh) next[result.id] = fresh;
    else if (result.status === 'unchanged' && next[result.id]) next[result.id] = { ...next[result.id], readAt: check.at };
  }
  return next;
}
export type CheckOutcome = { note?: string; unresolved?: string[] };
function recordOf(check: OpenCheck, status: CheckRecord['status'], outcome: CheckOutcome = {}): CheckRecord {
  const unresolved = (outcome.unresolved ?? []).map((item) => clean(item).slice(0, 240)).filter(Boolean).slice(0, 8);
  const note = clean(outcome.note).slice(0, 400);
  return {
    id: check.id,
    at: check.at,
    finishedAt: now(),
    status,
    day: check.day ?? knowledgeDay(check.at),
    changed: check.results.filter(needsReading).map((result) => result.id),
    failed: check.results.filter((result) => result.status === 'failed').map((result) => ({ source: result.id, error: result.error ?? 'It could not be read.' })),
    published: [...check.published],
    ...(check.repeats?.length ? { repeats: check.repeats } : {}),
    ...(unresolved.length ? { unresolved } : {}),
    ...(note ? { note } : {}),
  };
}
// The latest first. A check recorded twice is kept once.
async function appendRecords(records: CheckRecord[]) {
  if (!records.length) return;
  const ids = new Set(records.map((record) => record.id));
  await updateDocument<UpdatesDoc>(KNOWLEDGE_DOCS.updates, (doc) => {
    const current = updatesOf(doc);
    return { ...current, checks: [...records, ...current.checks.filter((record) => !ids.has(record.id))].slice(0, CHECKS_KEPT) };
  });
}
// What the model is handed: for a page that did not change, its name and nothing else.
function report(check: OpenCheck, said = '') {
  const toRead = check.results.filter(needsReading);
  const failed = check.results.filter((result) => result.status === 'failed');
  const outcome = toRead.length
    ? `${toRead.length} of ${check.results.length} watched pages ${toRead.length === 1 ? 'has' : 'have'} something to read. Publish only what a passage on one of Cognition’s own pages states, then call finish_cognition_check.`
    : failed.length === check.results.length
      ? 'None of the watched pages could be read, so nothing was compared and nothing changes. The published updates and the last readings are kept. The check is recorded as failed and closed. This is a failed check, not a day without change: say so.'
      : failed.length
        ? 'No page that could be read differs from its last reading. The check is recorded as incomplete and closed: there is nothing to read, publish or finish. This is not a clean day without change: say which pages were not read.'
        : 'No watched page differs from its last reading. The check is recorded as unchanged and closed: there is nothing to read, publish or finish.';
  const unread = failed.length && failed.length < check.results.length ? `${failed.length} could not be read and keep their last reading: ${failed.map((result) => result.id).join(', ')}.` : '';
  return {
    checkId: check.id,
    checkedAt: check.at,
    baseline: BASELINE.snapshot,
    changed: toRead.length,
    sources: check.results.map((result) => (result.status === 'unchanged' ? { id: result.id, status: result.status } : result)),
    note: [said, outcome, unread].filter(Boolean).join(' '),
  };
}

// Reads every watched page and compares it with its last reading. When none differs the check is
// recorded and closed here, and the caller is handed no page text. When some do, the check stays open
// with the lines that were added and removed, for the caller to read, publish from and finish.
//
// A trigger that has nothing to do reads no page and says which case it is: `in_progress` when another
// session is working an open check, and `already_checked` when a check has already read every page today.
// Either is recorded on the check it deferred to, so a trigger that was suppressed can still be seen.
export async function checkSources(deps: KnowledgeDeps) {
  const watch = watchOf(await readDocument<WatchDoc>(KNOWLEDGE_DOCS.watch));
  const open = watch.check;
  if (open && Date.now() - Date.parse(open.at) < OPEN_MS) {
    // The session that opened it is asking again: hand it the same check.
    if (!open.by || !deps.by || open.by === deps.by) return report(open, 'This check is already open, so no page was read again.');
    await updateDocument<WatchDoc>(KNOWLEDGE_DOCS.watch, (doc) => {
      if (!doc?.check || doc.check.id !== open.id) return false;
      doc.check.repeats = [...(doc.check.repeats ?? []), now()].slice(-REPEATS_KEPT);
      return doc;
    });
    return deferred(open.id, open.at, 'in_progress', 'Another run opened this check and is working it now. No page was read again, and this trigger is recorded on that check. Read, publish and finish nothing: reply that a check is already in progress.');
  }
  const day = deps.day ?? knowledgeDay();
  if (!open) {
    const done = updatesOf(await readDocument<UpdatesDoc>(KNOWLEDGE_DOCS.updates)).checks.find((record) => complete(record) && (record.day ?? knowledgeDay(record.at)) === day);
    if (done) {
      await updateDocument<UpdatesDoc>(KNOWLEDGE_DOCS.updates, (doc) => {
        const current = updatesOf(doc);
        if (!current.checks.some((record) => record.id === done.id)) return false;
        return { ...current, checks: current.checks.map((record) => (record.id === done.id ? { ...record, repeats: [...(record.repeats ?? []), now()].slice(-REPEATS_KEPT) } : record)) };
      });
      return deferred(
        done.id,
        done.at,
        'already_checked',
        `Every watched page was already read today (${day}, ${SCHEDULE.timezone}) and that check ended as “${done.status}”. No page was read again and nothing changes. This trigger is recorded on that check. Reply that today’s check was already done, with how it ended.`,
      );
    }
  }
  // A check left open ran out of time or stopped. Its readings were never kept, so the pages are compared
  // with the same starting point again and what it saw comes back.
  const abandoned = open ? [recordOf(open, 'abandoned', { note: 'Opened and never finished. Its readings were not kept, so what it saw is compared again.' })] : [];
  const check: OpenCheck = { id: randomUUID(), at: now(), day, ...(deps.by ? { by: deps.by } : {}), results: [], next: {}, reads: 0, published: [] };
  check.results = await Promise.all(WATCHED.map((source) => compare(source, watch.sources[source.id], check, deps)));
  const toRead = check.results.filter(needsReading);
  const out: { other?: OpenCheck } = {};
  await updateDocument<WatchDoc>(KNOWLEDGE_DOCS.watch, (doc) => {
    out.other = undefined;
    const current = watchOf(doc);
    // Another server opened a check while this one was reading. Theirs stands.
    if (current.check && current.check.id !== open?.id && Date.now() - Date.parse(current.check.at) < OPEN_MS) {
      out.other = current.check;
      return false;
    }
    return toRead.length ? { schema: SCHEMA, sources: current.sources, check } : { schema: SCHEMA, sources: commit(current.sources, check) };
  });
  const other = out.other;
  if (other)
    return other.by && deps.by && other.by !== deps.by
      ? deferred(other.id, other.at, 'in_progress', 'Another run opened a check while this one was reading, and is working it now. What this run read is dropped. Read, publish and finish nothing: reply that a check is already in progress.')
      : report(other, 'Another check was opened while this one was reading, so this is that check.');
  if (toRead.length) {
    await appendRecords(abandoned);
    return report(check);
  }
  // Nothing to read. Which of the three it is depends on how many pages answered, and they are never merged.
  const unread = check.results.filter((result) => result.status === 'failed').length;
  const record = recordOf(check, unread === check.results.length ? 'failed' : unread ? 'incomplete' : 'unchanged');
  await appendRecords([record, ...abandoned]);
  return { ...report(check), finished: true as const, status: record.status };
}
// What a trigger is handed when it deferred to another check and read nothing.
const deferred = (checkId: string, checkedAt: string, status: 'already_checked' | 'in_progress', note: string) => ({ checkId, checkedAt, baseline: BASELINE.snapshot, changed: 0, sources: [], finished: true as const, status, note });

// Reads one page on Cognition's own sites for the agent: a post a changed page points to, or a watched
// page in full. It needs an open check and counts against that check's allowance.
export async function readSource(address: string, deps: KnowledgeDeps) {
  const check = await openCheck();
  const checked = firstPartyUrl(address);
  if (!checked.ok) return { read: false as const, error: checked.error };
  try {
    const page = await readPage(check.id, checked.url, deps);
    return {
      read: true as const,
      url: checked.url.href,
      ...(page.title ? { title: page.title } : {}),
      ...(page.truncated ? { note: 'Only the first part of this page could be read. A passage further down cannot be quoted from it.' } : {}),
      text: page.text.slice(0, 24_000),
    };
  } catch (error) {
    rethrowAbort(error);
    return { read: false as const, error: failure(error) };
  }
}

// ---------------------------------------------------------------- Publishing
export type UpdateSourceInput = { url: string; passage: string; title?: string; date?: string };
export type UpdateInput = { id?: string; topic: Topic; change: Change; title: string; statement: string; supersedes?: string; date?: string; sources: UpdateSourceInput[] };
type Dropped = { url: string; reason: string };
// Publishes one update, or updates one already published. Every source is read again and kept only when
// it is a page on Cognition's own sites that holds the quoted passage. With no source left, nothing is saved.
export async function publishUpdate(input: UpdateInput, deps: KnowledgeDeps) {
  const check = await openCheck();
  const wanted = clean(input.id);
  const held = updatesOf(await readDocument<UpdatesDoc>(KNOWLEDGE_DOCS.updates)).updates;
  if (wanted && !held.some((update) => update.id === wanted)) throw new Error(`No published update has the id “${wanted.slice(0, 80)}”. Leave the id out to publish a new update, or read the published ones with cognition_knowledge.`);
  const stated = clean(input.date) ? sourceDate(input.date) : undefined;
  if (clean(input.date) && !stated) throw new Error(`“${clean(input.date).slice(0, 40)}” is not a date a source could state. Give YYYY-MM-DD, YYYY-MM or YYYY as the page states it, or leave the date out.`);

  const kept = new Map<string, KnowledgeSource>();
  const leftOut: Dropped[] = [];
  for (const source of input.sources) {
    const drop = (reason: string) => void leftOut.push({ url: clean(source.url).slice(0, 200), reason });
    const checked = firstPartyUrl(source.url);
    if (!checked.ok) {
      drop(checked.error);
      continue;
    }
    const passage = clean(source.passage);
    const dated = clean(source.date) ? sourceDate(source.date) : undefined;
    if (clean(source.date) && !dated) {
      drop(`“${clean(source.date).slice(0, 40)}” is not a date this source could carry. Give YYYY-MM-DD, YYYY-MM or YYYY as the page states it, or leave the date out.`);
      continue;
    }
    try {
      const page = await readPage(check.id, checked.url, deps);
      if (!holdsPassage(page.text, passage)) {
        drop(page.truncated ? 'The passage is not in the part of the page that could be read. Quote words from nearer its start.' : 'The passage is not on the page as quoted. Quote the page’s own words exactly.');
        continue;
      }
      const title = clean(source.title).slice(0, 160) || page.title;
      kept.set(canonicalUrl(checked.url), {
        url: checked.url.href,
        canonical: canonicalUrl(checked.url),
        ...(title ? { title } : {}),
        publisher: publisherOf(checked.url),
        ...(dated ? { date: dated } : {}),
        passage: passage.slice(0, 600),
        readAt: now(),
      });
    } catch (error) {
      rethrowAbort(error);
      drop('The page could not be read: ' + failure(error));
    }
  }
  if (!kept.size) throw new Error(`Nothing was published: no source could be confirmed. ${leftOut.map((entry) => `${entry.url}: ${entry.reason}`).join(' ')}`.trim());

  const sources = [...kept.values()];
  const id = wanted || slug(input.topic + ' ' + input.title).slice(0, 64);
  const date = stated ?? sources.map((source) => source.date).filter(Boolean).sort().at(-1);
  const supersedes = clean(input.supersedes).slice(0, 300);
  const at = now();
  const out: { state: 'new' | 'updated' } = { state: 'new' };
  await updateDocument<UpdatesDoc>(KNOWLEDGE_DOCS.updates, (doc) => {
    const current = updatesOf(doc);
    const before = current.updates.find((update) => update.id === id);
    out.state = before ? 'updated' : 'new';
    const update: KnowledgeUpdate = {
      id,
      topic: input.topic,
      change: input.change,
      title: clean(input.title).slice(0, 140),
      statement: clean(input.statement).slice(0, 500),
      ...(supersedes ? { supersedes } : {}),
      ...(date ? { date } : {}),
      sources,
      publishedAt: before?.publishedAt ?? at,
      confirmedAt: at,
      checkId: check.id,
    };
    return { ...current, updates: [update, ...current.updates.filter((entry) => entry.id !== id)].slice(0, UPDATES_KEPT) };
  });
  await updateDocument<WatchDoc>(KNOWLEDGE_DOCS.watch, (doc) => {
    if (!doc?.check || doc.check.id !== check.id || doc.check.published.includes(id)) return false;
    doc.check.published.push(id);
    return doc;
  });
  return {
    published: out.state,
    id,
    topic: input.topic,
    sources: sources.map((source) => source.url),
    ...(leftOut.length ? { leftOut, note: 'A source that was left out is not part of the update. Fix the quotation or drop the source. Do not publish around it.' } : {}),
  };
}

// Closes the open check: records how it ended, and keeps its readings as the starting point of the next.
export async function finishCheck(outcome: CheckOutcome = {}) {
  const check = await openCheck();
  const record = recordOf(check, check.published.length ? 'published' : 'nothing_supported', outcome);
  await appendRecords([record]);
  await updateDocument<WatchDoc>(KNOWLEDGE_DOCS.watch, (doc) => {
    if (!doc?.check || doc.check.id !== check.id) return false;
    return { schema: SCHEMA, sources: commit(doc.sources, doc.check) };
  });
  return {
    finished: true as const,
    status: record.status,
    changed: record.changed,
    published: record.published,
    ...(record.unresolved ? { unresolved: record.unresolved } : {}),
    note: 'The check is closed and its readings are the starting point of the next one. Finishing looked nothing up and published nothing.',
  };
}

// ---------------------------------------------------------------- The way in
// A check that completed this long ago is too old to vouch for a launch, a price or a customer story.
const STALE_MS = 3 * 24 * 60 * 60_000;
export type PublishedUpdate = {
  id: string;
  topic: Topic;
  change: Change;
  // The skill whose text this update stands beside and replaces on the same point.
  amends: string;
  title: string;
  statement: string;
  supersedes?: string;
  date?: string;
  sources: { url: string; title?: string; date?: string; passage: string }[];
  publishedAt: string;
  confirmedAt: string;
};
export type CurrentKnowledge = {
  asOf: string;
  baseline: { snapshot: string; skills: Record<Topic, string> };
  //   current        Cognition's own pages were checked within the last three days
  //   stale          the last check that completed is older than that
  //   never_checked  no check has completed on this server: the baseline stands alone
  //   unavailable    the updates could not be read just now: the baseline stands alone
  freshness: 'current' | 'stale' | 'never_checked' | 'unavailable';
  // The last check that read at least one page. `unread` names the watched pages it could not read, so a
  // check that compared only some of them is never taken for one that compared them all.
  checked?: { at: string; status: CheckRecord['status']; unread?: string[] };
  // Present when the most recent check read nothing: it failed, or was opened and never finished. That
  // says nothing about whether Cognition's pages changed, and is kept apart from `checked` for that reason.
  failedAttempt?: { at: string; status: 'failed' | 'abandoned' };
  updates: PublishedUpdate[];
  note: string;
};
const served = (update: KnowledgeUpdate): PublishedUpdate => ({
  id: update.id,
  topic: update.topic,
  change: update.change,
  amends: BASELINE.skills[update.topic],
  title: update.title,
  statement: update.statement,
  ...(update.supersedes ? { supersedes: update.supersedes } : {}),
  ...(update.date ? { date: update.date } : {}),
  sources: update.sources.map((source) => ({ url: source.url, ...(source.title ? { title: source.title } : {}), ...(source.date ? { date: source.date } : {}), passage: source.passage })),
  publishedAt: update.publishedAt,
  confirmedAt: update.confirmedAt,
});

// The current Cognition knowledge: which skills are the baseline and how old they are, every update
// published since with its sources, and how recently Cognition's own pages were checked. It reads one
// document and asks no page, so calling it costs nothing. It never throws for a store that cannot be
// read: the baseline is always usable, and the answer says the updates were not.
export async function currentKnowledge(filter: { topics?: readonly Topic[] } = {}): Promise<CurrentKnowledge> {
  const baseline = { snapshot: BASELINE.snapshot, skills: { ...BASELINE.skills } };
  const stands = `The baseline is the cognition-* skills, snapshot ${BASELINE.snapshot}.`;
  let doc: UpdatesDoc;
  try {
    doc = updatesOf(await readDocument<UpdatesDoc>(KNOWLEDGE_DOCS.updates));
  } catch (error) {
    return { asOf: now(), baseline, freshness: 'unavailable', updates: [], note: `${stands} The updates published since could not be read (${failure(error)}), so use the skills as written and say that recent changes could not be checked.` };
  }
  const wanted = filter.topics?.length ? new Set<Topic>(filter.topics) : null;
  const updates = doc.updates
    .filter((update) => update.confirmedAt.slice(0, 10) >= BASELINE.snapshot && (!wanted || wanted.has(update.topic)))
    .sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt))
    .map(served);
  // The latest record first. A check that read nothing is reported beside the last one that read
  // something, and never in its place.
  const newest = doc.checks[0];
  const failedAttempt = newest && !readSomething(newest) ? { at: newest.at, status: newest.status === 'failed' ? ('failed' as const) : ('abandoned' as const) } : undefined;
  const tried = failedAttempt
    ? ` The most recent check, on ${failedAttempt.at.slice(0, 10)}, ${failedAttempt.status === 'failed' ? 'could not read any of the pages' : 'was opened and never finished'}. That is a failed check, not a day without change.`
    : '';
  const last = doc.checks.find(readSomething);
  if (!last)
    return {
      asOf: now(),
      baseline,
      freshness: 'never_checked',
      ...(failedAttempt ? { failedAttempt } : {}),
      updates,
      note: `${stands} No check of Cognition’s own pages has completed on this server, so the skills stand as written, as of their snapshot.${tried}`,
    };
  const day = last.at.slice(0, 10);
  const stale = Date.now() - Date.parse(last.at) > STALE_MS;
  const unread = (last.failed ?? []).map((entry) => entry.source);
  const use = updates.length
    ? 'Each update below replaces what the skill named in `amends` says on the same point. Cite its source and date when you use it.'
    : 'No change has been published since the snapshot for what you asked about, so the skills stand as written.';
  const age = stale
    ? `Cognition’s own pages were last checked on ${day}, and the daily check has not completed since. Say that the Cognition knowledge may be out of date before you rely on a recent launch, price or customer story.`
    : `Cognition’s own pages were last checked on ${day}.`;
  const partial = unread.length ? ` That check could not read ${unread.length} of the watched pages (${unread.join(', ')}), so a change on them may be missing.` : '';
  return {
    asOf: now(),
    baseline,
    freshness: stale ? 'stale' : 'current',
    checked: { at: last.at, status: last.status, ...(unread.length ? { unread } : {}) },
    ...(failedAttempt ? { failedAttempt } : {}),
    updates,
    note: `${stands} ${age}${partial}${tried} ${use}`,
  };
}

// The same updates as text a claim may be quoted from, for a check that accepts a quotation only when a
// text it holds states it word for word. Drafting has one (the `Knowledge` list in lib/outreach.ts), and
// this is that shape: one entry per cited page, holding the passage the server read there and nothing a
// model wrote, named by the page's address and dated as the page dates it. So a proof quoted from an
// update is saved with the page and the date it came from. Something Cognition has retired is not offered
// as a proof.
export type QuotableKnowledge = { source: string; snapshot?: string; text: string };
export function quotableUpdates(current: Pick<CurrentKnowledge, 'updates'>): QuotableKnowledge[] {
  return current.updates
    .filter((update) => update.change !== 'retired')
    .flatMap((update) =>
      update.sources.map((source) => {
        const snapshot = source.date ?? update.date;
        return { source: source.url, ...(snapshot ? { snapshot } : {}), text: source.passage };
      }),
    );
}
