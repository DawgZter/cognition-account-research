// Semantic account search, on the server. Server only: the search route imports this, client components never do.
//
// The dialog finds records that hold the text typed. This finds the ones that mean it: "who signs the
// contract" has no word in common with the person it should find. SubQ Snap does the reading.
// Its Decisions endpoint takes a state and a question with named options, and answers with a probability
// for each option. The state is the search, the options are the account's own search results, and the
// probabilities rank them.
//
// An account with more options than one small question holds is asked about in several questions at once,
// and then in one more that compares what stood out in each. Every option is still read by the model for
// every search: nothing is left out for holding none of the words typed. See "Asking in parts".
//
// What keeps this from being a model anyone can talk to:
//   - A request carries a search and nothing else. The model, the question and the options are fixed here,
//     and the options are built on the server from the account named in the address.
//   - The answer that leaves is a list of result names the server itself built. Nothing the model wrote
//     reaches the browser, so a result opens the address the page was rendered with.
//   - The key is read from SUBQ_API_KEY in the server's environment, and sent only to SubQ's own address.
//   - Emails and phone numbers are taken out of every option, and a search that holds one is never sent.
import { createHash } from 'node:crypto';
import { fromLive } from './live-model.ts';
import { readLive } from './live.ts';
import { createModel, sample, type Model } from './model.ts';
import { entryId, semanticDeadline, semanticQuery, withoutContacts, type Keyed } from './search.ts';

export const SUBQ_URL = 'https://api.subq.ai/v1/systemone';
export const SUBQ_MODEL = 'subq-snap-1.3';
// The route under an account that answers a search, and the address the dialog is given for it. Without a
// key there is none, so the dialog offers the search it always had and never asks.
export const searchPath = (base: string) => base + '/search';
export const semanticHref = (base: string) => (process.env.SUBQ_API_KEY ? searchPath(base) : undefined);

// A search result as the model may read it: what the dialog's row shows in words. No address, no portrait.
export type Target = Keyed & { meta?: string; tag?: string };
export type Indexed = { base: string; name: string; scopes: [string, string][]; entries: Target[] };

// The results of the account an address names, built on the server from the account's own data: the sample
// by its slug under /[account], a researched account by its domain under /accounts/[domain]. Null when the
// address names no account. A request has no other say in what the model is asked about.
export async function accountIndex({ account, domain }: { account?: string; domain?: string }): Promise<Indexed | null> {
  let m: Model | null = null;
  if (domain == null) m = account === sample.account.slug ? sample : null;
  else {
    try {
      const record = await readLive(decodeURIComponent(domain));
      m = record ? createModel(fromLive(record)) : null;
    } catch {
      // An address that is not a domain, or a record that cannot be read.
      m = null;
    }
  }
  return m ? { base: m.base, name: m.account.name, scopes: m.searchScopes, entries: m.searchIndex() } : null;
}

// `options` is the endpoint's own ceiling for a choice. The rest bound what one search can cost.
// `passages` is the most options one record's text beyond its first may take, and `passageShare` the part
// of a full question kept for such options when the records alone would fill it.
// `timeoutMs` is all the time one request has, from when it arrives: lib/search.ts sets it together with
// how long the browser waits. `leastMs` is the least of it that must be left for the model to be asked at
// all, and `restSeconds` how long the dialog is told to leave the server alone after a search ran out of time.
// `firstShare` is the part of the time left that the questions asked at once may take, when a search is
// asked in parts. The rest is the comparison's.
export const limits = { options: 2500, optionChars: 240, passages: 20, passageShare: 0.2, inputChars: 200_000, results: 12, bodyBytes: 1024, timeoutMs: semanticDeadline.serverMs, leastMs: 1500, restSeconds: 60, firstShare: 2 / 3 };
// Which options count as results. Probabilities are shared between the options, so the bar follows how many
// there are: a record has to beat an even split several times over, and stand within reach of the best one.
// Nothing is a result when half the belief or more sits on "no record".
// These are set by reasoning, not yet by measurement against the live model.
export const bar = { none: 0.5, floor: 0.1, chance: 4, ofTop: 0.25 };
// Ceilings on searches that reach the model, counted in this server instance's memory. A search is counted
// once however many questions it is asked in: `tuning` bounds those.
export const caps = { windowMs: 60_000, perClient: 40, perAccount: 120, overall: 240, inFlight: 8, cacheMs: 10 * 60_000, cached: 500 };

// How a search of a large account is asked. The model's time for one question grows much faster than the
// number of options in it: on 9 Dec 2026 one question of 123 options took 16 to 18 seconds, and the same
// 123 options asked as four questions at once, then one comparison of the two that stood out most in each,
// took 0.7 to 1.1 seconds in all and put the expected record first on four different searches.
//   - `partOptions` is how many options one question holds. An account with no more than that is asked in
//     one question, as it always was. Set as large as `limits.options`, every account is.
//   - `parts` is the most questions one search is asked in at once, so a search is never more calls to the
//     model than that and the comparison. An account with more options than that many questions of
//     `partOptions` hold is still read whole: its questions are wider, and slower, and none of its options
//     is left out. How slow a wider question is has not been measured.
//   - `advance` is how many records each question sends on to the comparison whatever it holds for them.
//     `advanceMost` is how many it may send when more than that would be results by its own answer, so a
//     search several records answer does not lose the ones that happened to share a question.
//   - `finalOptions` is the most options the comparison holds. 0 asks no comparison: the answer is then
//     what the questions each found on their own.
//   - `atOnce` is how many questions of one search wait on the model together.
// Each can be set in the server's environment, by the name beside it in `KNOBS`, without a change here.
export const tuning = { partOptions: 32, parts: 8, advance: 2, advanceMost: 4, finalOptions: 32, atOnce: 8 };
export type Tuning = typeof tuning;
const KNOBS: Record<keyof Tuning, [variable: string, least: number, most: number]> = {
  partOptions: ['SEMANTIC_PART_OPTIONS', 2, limits.options - 1],
  parts: ['SEMANTIC_PARTS', 1, 64],
  advance: ['SEMANTIC_ADVANCE', 1, limits.results],
  advanceMost: ['SEMANTIC_ADVANCE_MOST', 1, limits.results],
  finalOptions: ['SEMANTIC_FINAL_OPTIONS', 0, limits.options - 1],
  atOnce: ['SEMANTIC_AT_ONCE', 1, 64],
};
// The settings in force: `tuning`, then what the environment sets, then `over`. A value that is not a whole
// number is not a setting, and one outside a knob's range is brought to its nearest end.
export function tuned(env: Record<string, string | undefined> = process.env, over: Partial<Tuning> = {}): Tuning {
  const set = { ...tuning };
  for (const name of Object.keys(KNOBS) as (keyof Tuning)[]) {
    const [variable, least, most] = KNOBS[name];
    const written = (env[variable] ?? '').trim();
    const given = over[name] ?? (/^\d{1,6}$/.test(written) ? Number(written) : undefined);
    if (given != null && Number.isInteger(given)) set[name] = Math.min(most, Math.max(least, given));
  }
  set.advanceMost = Math.max(set.advance, set.advanceMost);
  return set;
}

const QUESTION = 'match';
const NONE = 'none';
const INSTRUCTIONS = 'A sales rep is searching the research records held for this account. Which record best answers the search? Judge by meaning, not only by shared words.';

// ---------------------------------------------------------------- What the model reads
const clean = (text?: string) => withoutContacts(text ?? '');
// It reads what the search on text reads: the row's own lines, then the text a row shows only on a match,
// such as the whole of a post. A line that text already holds is not written twice, so an option's
// allowance goes to words and not to a passage repeated inside the post it was quoted from.
//
// One option holds so many characters, and a post or a source's passage runs to several times that. So a
// record is one option or several: the first is its text from the start, as it always was, and each one
// after is the next passage of the same text under the record's own name. A sentence at the end of a
// long post is then in the question, and not only the post's opening.
const SEP = ' · ';
// Where a sentence, or one of a record's own lines, ends inside a text.
const STOP = /[.!?…·]["'”’)\]]*\s/g;
function lastStop(text: string) {
  let end = -1;
  STOP.lastIndex = 0;
  for (let found = STOP.exec(text); found; found = STOP.exec(text)) end = found.index + found[0].length;
  return end;
}
// Every piece is cleaned of contacts before it is joined, and a passage is a stretch of that cleaned text,
// so no option holds a contact the text did not. The mark of a passage is followed by a space, so it is
// never read together with a word that starts with "@".
function optionTexts(entry: Target, kind: string): string[] {
  const title = clean(entry.title);
  if (!title) return [];
  const more = (entry.more ?? []).map(clean);
  const lines = entry.details.map(clean).filter((line) => !more.some((text) => text.includes(line)));
  const rest = [...new Set([...lines, ...more, clean(entry.tag), clean(entry.meta)].filter(Boolean))];
  const name = kind + ': ' + title;
  const whole = [name, ...rest].join(SEP);
  const cut = limits.optionChars;
  const texts = [whole.slice(0, cut)];
  if (whole.length <= cut) return texts;

  const lead = name.slice(0, cut / 4) + SEP + '… ';
  const room = cut - lead.length;
  // The first passage starts with the sentence the first option was cut inside, where that repeats less
  // than half a passage, and otherwise with the word it was cut inside.
  const sentence = lastStop(whole.slice(0, cut));
  const word = whole.lastIndexOf(' ', cut) + 1;
  let from = sentence >= cut - room / 2 ? sentence : word > cut - 40 ? word : cut;
  while (from < whole.length && texts.length <= limits.passages) {
    let to = whole.length;
    if (to - from > room) {
      // A passage ends with a sentence where that leaves it at least half full, and otherwise at a word.
      const stop = lastStop(whole.slice(from, from + room));
      const space = whole.lastIndexOf(' ', from + room);
      to = stop >= room / 2 ? from + stop : space >= from + room / 2 ? space + 1 : from + room;
    }
    const passage = whole.slice(from, to).trim();
    if (passage) texts.push(lead + passage);
    from = to;
  }
  return texts;
}
// The options of one search, and the result each stands for. An option is named r0, r1 and so on, never by
// a record's own key, so what the model returns can only point at a place in `ids`. A record with
// passages holds several places there, all under its one name, and `readAnswer` makes one result of them.
// An account with more results than one question holds loses the tail of its largest scope first, such as
// a long org chart. Those rows are still found by the text typed.
// Every record's first option comes before any passage, so a record's place in the question does not
// depend on how long another record is. The passages follow in rounds: the first of every record that has
// one, then the second, so where the question runs out it is the far end of the longest texts that is
// left to the text typed. When the records alone would fill the question, the tail of the largest scope
// gives way a little sooner, and passages have at most `passageShare` of it.
export function candidates(index: Indexed) {
  const label = new Map(index.scopes);
  const size: Record<string, number> = {};
  for (const entry of index.entries) size[entry.scope] = (size[entry.scope] ?? 0) + 1;
  const rows = index.entries.map((entry, at) => ({ entry, at })).sort((a, b) => size[a.entry.scope] - size[b.entry.scope] || a.at - b.at);
  const most = { options: limits.options - 1, chars: limits.inputChars };
  const share = { options: Math.floor(most.options * limits.passageShare), chars: Math.floor(most.chars * limits.passageShare) };
  const options: Record<string, string> = {};
  const ids: string[] = [];
  let chars = 0;
  const add = (id: string, text: string) => {
    options['r' + ids.length] = text;
    ids.push(id);
    chars += text.length;
  };
  // What the passages of the records taken so far would fill, and those records.
  let wanted = { options: 0, chars: 0 };
  const long: { id: string; passages: string[] }[] = [];
  for (const { entry } of rows) {
    const [first, ...passages] = optionTexts(entry, label.get(entry.scope) ?? entry.scope);
    if (!first) continue;
    const next = { options: wanted.options + passages.length, chars: wanted.chars + passages.reduce((sum, text) => sum + text.length, 0) };
    if (ids.length + 1 + Math.min(next.options, share.options) > most.options) break;
    if (chars + first.length + Math.min(next.chars, share.chars) > most.chars) break;
    wanted = next;
    const id = entryId(entry);
    add(id, first);
    if (passages.length) long.push({ id, passages });
  }
  rounds: for (let round = 0; round < limits.passages; round++) {
    let placed = false;
    for (const { id, passages } of long) {
      const text = passages[round];
      if (!text) continue;
      if (ids.length >= most.options || chars + text.length > most.chars) break rounds;
      add(id, text);
      placed = true;
    }
    if (!placed) break;
  }
  return { options, ids };
}
export function decisionBody(index: Indexed, query: string, options: Record<string, string>) {
  return {
    model: SUBQ_MODEL,
    state: { account: index.name, search: query },
    questions: { [QUESTION]: { type: 'choice', instructions: INSTRUCTIONS, criteria: { ...options, [NONE]: 'No record relates to the search.' } } },
  };
}
// The results in an answer, the closest first. Null when the answer is not the shape the endpoint documents.
// `ids` names the record each option stands for, and a record with passages is named more than once. It is
// one result all the same. It counts when one of its options clears the bar an option always had to, so an
// even split says nothing however many options a record holds. Its place is by what all of its options
// hold together, since belief in a record is shared between the passages that speak for it.
export function readAnswer(reply: unknown, ids: string[]): string[] | null {
  const read = beliefs(reply, ids);
  return read && standing(read);
}
// What one answer holds: the belief in "no record", and each record asked about with the belief all of its
// options hold together (`p`), the most any one of them holds (`peak`) and which option that is (`at`),
// the likeliest record first. Null when the answer is not the shape the endpoint documents.
type Belief = { id: string; p: number; peak: number; at: number };
type Read = { none: number; asked: number; rows: Belief[] };
function beliefs(reply: unknown, ids: string[]): Read | null {
  const probabilities = (reply as any)?.answers?.[QUESTION]?.probabilities;
  if (!probabilities || typeof probabilities !== 'object' || Array.isArray(probabilities)) return null;
  const share = (name: string) => {
    const p = Object.hasOwn(probabilities, name) ? probabilities[name] : 0;
    return typeof p === 'number' && Number.isFinite(p) && p > 0 ? Math.min(p, 1) : 0;
  };
  const records = new Map<string, Belief>();
  ids.forEach((id, n) => {
    const p = share('r' + n);
    const held = records.get(id);
    if (!held) return void records.set(id, { id, p, peak: p, at: n });
    held.p += p;
    if (p > held.peak) [held.peak, held.at] = [p, n];
  });
  return { none: share(NONE), asked: ids.length, rows: [...records.values()].sort((a, b) => b.p - a.p) };
}
// The records of one answer that are results, by the rule above.
function standing({ none, asked, rows }: Read): string[] {
  if (none >= bar.none) return [];
  const least = Math.min(bar.floor, bar.chance / (asked + 1));
  const scored = rows.filter((row) => row.peak > 0 && row.peak >= least);
  if (!scored.length) return [];
  return scored.filter((row) => row.p >= bar.ofTop * scored[0].p).slice(0, limits.results).map((row) => row.id);
}

// ---------------------------------------------------------------- Asking in parts
// One question's time grows much faster than its options, so a question of many options is asked as
// several small ones at once, and what stood out in each is then compared in one more small question.
// Two short waits take a small part of the time of one long one (`tuning` has the measurement).
//
// What this keeps:
//   - Every option of `candidates` is in exactly one of the questions, so the model reads all of the
//     account for every search: each post and reply, each passage of a long source or an archived job
//     posting. No option is chosen or dropped by the words typed, so a paraphrase is found as before.
//   - The options are dealt in turn, the first to the first question, the second to the second, so each
//     question holds a like mix of scopes and none holds all of one. A long record's passages are spread
//     the same way, and it can stand out in whichever question holds the passage that answers.
//   - A record is one result however many questions and options spoke for it. It goes to the comparison
//     once, as the option that held the most belief, which for a long record is the passage that answers.
//   - The comparison is one question of the same shape, so the answer is read by the same rule: the same
//     bar, "no record" and all, and the same dozen results. A question on its own can only say what stands
//     out among its own options, and the comparison is where records from different ones are weighed.
//   - An option still only ever names a place in a list this server built.
export type Part = { options: Record<string, string>; ids: string[]; at: number[] };
// The questions one search is asked in. `at` is the place each option holds in the whole question.
// One part, when the options fit in one, is the whole question as `candidates` built it. There are never
// more than `atMost` parts: past that many of `most` options each, the parts grow and still hold every option.
export function partsOf(whole: { options: Record<string, string>; ids: string[] }, most = tuning.partOptions, atMost = tuning.parts): Part[] {
  const count = Math.max(1, Math.min(atMost, Math.ceil(whole.ids.length / Math.max(1, most))));
  const parts: Part[] = Array.from({ length: count }, () => ({ options: {}, ids: [], at: [] }));
  whole.ids.forEach((id, n) => {
    const part = parts[n % count];
    part.options['r' + part.ids.length] = whole.options['r' + n];
    part.ids.push(id);
    part.at.push(n);
  });
  return parts;
}
// The records the questions send on, the likeliest first. Each question sends its likeliest `advance`
// whatever it holds for them: a question none of whose options answer the search still says which came
// nearest, and whether that is near enough is for the comparison to say. It sends more, up to
// `advanceMost`, where they are results by its own answer. A record that stood out in several questions
// is named once, by the option and the belief of the question that held the most for it. Beliefs of
// different questions are not summed: each question shares its own belief out among its own options.
type Finalist = { id: string; p: number; text: string; at: number; own: boolean };
function finalists(read: { part: Part; answer: Read }[], set: Tuning): Finalist[] {
  const best = new Map<string, Finalist>();
  for (const { part, answer } of read) {
    const own = new Set(standing(answer));
    const sent = answer.rows.filter((row, n) => row.p > 0 && (n < set.advance || own.has(row.id))).slice(0, set.advanceMost);
    for (const row of sent) {
      const held = best.get(row.id);
      const here = { id: row.id, p: row.p, text: part.options['r' + row.at], at: part.at[row.at], own: own.has(row.id) };
      best.set(row.id, held ? { ...(here.p > held.p ? here : held), own: held.own || here.own } : here);
    }
  }
  return [...best.values()].sort((a, b) => b.p - a.p || a.at - b.at);
}
// The answer without a comparison: the records that were results by their own question's answer, the
// likeliest first. It is the answer of a search set to ask no comparison (`finalOptions` 0).
function uncompared(sent: Finalist[]): string[] {
  const own = sent.filter((row) => row.own);
  return own.filter((row) => row.p >= bar.ofTop * own[0].p).slice(0, limits.results).map((row) => row.id);
}
// Does `work` for every item, no more than `atOnce` of them at a time, and keeps the items' order.
async function inTurn<T, R>(items: T[], atOnce: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const done: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const n = next++;
      done[n] = await work(items[n]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, atOnce), items.length) }, worker));
  return done;
}

// ---------------------------------------------------------------- Ceilings
// Counts calls per caller, per account and in all over a sliding minute, holds the calls in flight, and
// keeps recent answers. It lives in one server instance's memory: a second instance counts for itself.
export function createGuard(now: () => number = Date.now) {
  const windows = new Map<string, number[]>();
  const answers = new Map<string, { ids: string[]; until: number }>();
  let open = 0;
  return {
    // 0 when the call may go ahead, and then it is counted. Otherwise how many milliseconds to wait.
    admit(client: string, account: string): number {
      const t = now();
      const checks: [string, number][] = [['client:' + client, caps.perClient], ['account:' + account, caps.perAccount], ['all', caps.overall]];
      let wait = open >= caps.inFlight ? 1000 : 0;
      const recent = checks.map(([name, most]) => {
        const hits = (windows.get(name) ?? []).filter((at) => t - at < caps.windowMs);
        if (hits.length >= most) wait = Math.max(wait, hits[0] + caps.windowMs - t);
        return hits;
      });
      if (wait) return wait;
      checks.forEach(([name], n) => windows.set(name, [...recent[n], t]));
      if (windows.size > 4096) for (const [name, hits] of windows) if (!hits.some((at) => t - at < caps.windowMs)) windows.delete(name);
      return 0;
    },
    enter() {
      open += 1;
      let left = false;
      return () => {
        if (!left) open -= 1;
        left = true;
      };
    },
    recall(key: string) {
      const held = answers.get(key);
      if (held && held.until > now()) return held.ids;
      answers.delete(key);
      return undefined;
    },
    keep(key: string, ids: string[]) {
      answers.delete(key);
      answers.set(key, { ids, until: now() + caps.cacheMs });
      while (answers.size > caps.cached) answers.delete(answers.keys().next().value!);
    },
  };
}
export type Guard = ReturnType<typeof createGuard>;
const shared = createGuard();

// ---------------------------------------------------------------- The route
const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });

// A browser says where a request came from, and a page on another site cannot say otherwise. A request
// with neither header is not from a page at all, and has passed the deployment's own protection to be here.
function fromAnotherSite(request: Request) {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site !== 'same-origin';
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const from = new URL(origin).host;
    return ![request.headers.get('x-forwarded-host'), request.headers.get('host'), new URL(request.url).host].includes(from);
  } catch {
    return true;
  }
}
// The search in a request: `{ "q": "…" }` as JSON, and small. Anything else in the body is ignored.
async function searchIn(request: Request): Promise<string | null> {
  if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) return null;
  if (Number(request.headers.get('content-length') ?? 0) > limits.bodyBytes) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limits.bodyBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return typeof body?.q === 'string' ? body.q : null;
  } catch {
    return null;
  }
}

// `deadlineMs` and `now` stand in for the request's time and the clock, for a check that cannot wait seconds.
// `tuning` sets how a large account is asked, over `tuning` above and the environment: a measurement sets it.
export type SearchDeps = { key?: string; fetcher?: typeof fetch; guard?: Guard; deadlineMs?: number; now?: () => number; tuning?: Partial<Tuning> };
// A search that ran out of time. The dialog is told how long to leave the server alone: the next search of
// the same records would take as long, and each one that runs out is a call paid for and thrown away.
const outOfTime = () => reply({ error: 'timeout' }, 504, { 'retry-after': String(limits.restSeconds) });

// Why a question went unanswered, and the line for the log. The line is fixed text and a status: never the
// key, the search or the records.
type Failure = { failed: 'cancelled' | 'busy' | 'timeout' | 'upstream'; line?: string };
const refusal = ({ failed }: Failure) =>
  failed === 'cancelled'
    ? reply({ error: 'cancelled' }, 499)
    : failed === 'timeout'
      ? outOfTime()
      : failed === 'busy'
        ? reply({ error: 'busy' }, 429, { 'retry-after': '30' })
        : reply({ error: 'upstream' }, 502);
// One question put to the model: what it holds for each record asked about, or why it has no answer.
// It never throws. A question whose time is already up, or whose request was cancelled, is not sent.
type Asking = { index: Indexed; query: string; key: string; fetcher: typeof fetch; request: Request };
async function ask(asking: Asking, question: { options: Record<string, string>; ids: string[] }, signal: AbortSignal): Promise<{ answer: Read } | Failure> {
  const { request } = asking;
  const cancelled: Failure = { failed: 'cancelled' };
  const late: Failure = { failed: 'timeout', line: 'Semantic search: SubQ did not answer in time' };
  if (request.signal.aborted) return cancelled;
  if (signal.aborted) return late;
  try {
    const response = await asking.fetcher(SUBQ_URL, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + asking.key, 'content-type': 'application/json' },
      body: JSON.stringify(decisionBody(asking.index, asking.query, question.options)),
      cache: 'no-store',
      redirect: 'error',
      signal,
    });
    if (!response.ok) return { failed: response.status === 429 ? 'busy' : 'upstream', line: 'Semantic search: SubQ answered ' + response.status };
    const answer = beliefs(await response.json().catch(() => null), question.ids);
    return answer ? { answer } : { failed: 'upstream', line: 'Semantic search: SubQ answered in a shape this does not read' };
  } catch (error) {
    if (request.signal.aborted) return cancelled;
    const timedOut = (error as Error)?.name === 'TimeoutError' || (signal.aborted && (signal.reason as Error)?.name === 'TimeoutError');
    return timedOut ? late : { failed: 'upstream', line: 'Semantic search: SubQ could not be reached' };
  }
}
// Each kind of failure is logged once for a search, however many of its questions it ended.
const logged = (failures: Failure[]) => {
  for (const line of new Set(failures.map((failure) => failure.line))) if (line) console.error(line);
};
// Answers POST <account>/search with `{ ids }`: the names of the account's own results that answer the
// search, the closest first. `load` reads the account the address names, or null when it names none.
// Every failure is a status and a word. The dialog falls back to the matches on the text typed.
export async function answerSearch(request: Request, load: () => Promise<Indexed | null>, deps: SearchDeps = {}): Promise<Response> {
  const now = deps.now ?? Date.now;
  const arrived = now();
  if (fromAnotherSite(request)) return reply({ error: 'forbidden' }, 403);
  const key = deps.key ?? process.env.SUBQ_API_KEY;
  if (!key) return reply({ error: 'unavailable' }, 503, { 'retry-after': '300' });
  const typed = await searchIn(request).catch(() => null);
  if (typed == null) return reply({ error: 'bad_request' }, 400);
  const index = await load();
  if (!index) return reply({ error: 'not_found' }, 404);
  const query = semanticQuery(typed, index.entries);
  if (!query) return reply({ ids: [] });
  const { options, ids } = candidates(index);
  if (!ids.length) return reply({ ids: [] });

  // The same search of the same records has one answer for a while, whoever asks. Asked in parts, it is
  // the answer of the settings it was asked with: one question is one question whatever they are.
  const guard = deps.guard ?? shared;
  const set = tuned(process.env, deps.tuning);
  const parts = partsOf({ options, ids }, set.partOptions, set.parts);
  const cacheKey = createHash('sha256')
    .update(JSON.stringify(parts.length > 1 ? [index.base, query.toLowerCase(), options, set] : [index.base, query.toLowerCase(), options]))
    .digest('hex');
  const held = guard.recall(cacheKey);
  if (held) return reply({ ids: held });
  // The model has what is left of the request's time once the account has been read. With too little left
  // it is not asked: the call would be cut off before it could answer, and would count all the same.
  const deadline = deps.deadlineMs ?? limits.timeoutMs;
  const left = Math.floor(deadline - (now() - arrived));
  if (left < Math.min(limits.leastMs, deadline / 2)) {
    console.error('Semantic search: the account took too long to read');
    return outOfTime();
  }
  const client = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
  const wait = guard.admit(client, index.base);
  if (wait) return reply({ error: 'busy' }, 429, { 'retry-after': String(Math.ceil(wait / 1000)) });

  const leave = guard.enter();
  try {
    const asking: Asking = { index, query, key, fetcher: deps.fetcher ?? fetch, request };
    // Closing the dialog or typing on cancels the request, and that cancels every call to the model
    // made for it. So does the end of the time a call was given.
    const within = (ms: number) => AbortSignal.any([request.signal, AbortSignal.timeout(Math.max(1, Math.floor(ms)))]);

    // An account that fits one question is asked in one, and its answer is the search's.
    if (parts.length === 1) {
      const only = await ask(asking, parts[0], within(left));
      if ('failed' in only) {
        logged([only]);
        return refusal(only);
      }
      const found = standing(only.answer);
      guard.keep(cacheKey, found);
      return reply({ ids: found });
    }

    // A larger one is asked in parts at once. They share one stretch of time, and a part not yet sent
    // when it ends is not sent.
    const began = now();
    const first = within(left * limits.firstShare);
    const asked = await inTurn(parts, set.atOnce, (part) => ask(asking, part, first));
    if (request.signal.aborted) return refusal({ failed: 'cancelled' });
    const failures = asked.filter((one): one is Failure => 'failed' in one);
    const read = asked.flatMap((one, n) => ('failed' in one ? [] : [{ part: parts[n], answer: one.answer }]));
    // A search is answered only when every part was read. An answer from some of the account would look
    // whole to the dialog, which keeps what it is given for a search. A failure leaves it with the matches
    // on the text typed, and the search can be asked again. The dialog is told why, the plainest reason first.
    if (failures.length) {
      logged(failures);
      return refusal(failures.find((one) => one.failed === 'busy') ?? failures.find((one) => one.failed === 'timeout') ?? { failed: 'upstream' });
    }
    const answered = (found: string[]) => {
      guard.keep(cacheKey, found);
      return reply({ ids: found });
    };

    const sent = finalists(read, set);
    if (!sent.length) return answered([]);
    if (!set.finalOptions) return answered(uncompared(sent));
    // The comparison: the likeliest of what was sent on, each as the option that spoke for it, in the
    // order the whole question had them, so no question's belief is handed to the model as a hint.
    const compared = sent.slice(0, set.finalOptions).sort((a, b) => a.at - b.at);
    const comparison = { options: Object.fromEntries(compared.map((row, n): [string, string] => ['r' + n, row.text])), ids: compared.map((row) => row.id) };
    const last = await ask(asking, comparison, within(left - (now() - began)));
    // Without the comparison there is no answer either: what each part found on its own is not the search's.
    if ('failed' in last) {
      logged([last]);
      return refusal(last);
    }
    return answered(standing(last.answer));
  } finally {
    leave();
  }
}
