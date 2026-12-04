// Semantic account search, on the server. Server only: the search route imports this, client components never do.
//
// The dialog finds records that hold the text typed. This finds the ones that mean it: "who signs the
// contract" has no word in common with the person it should find. One call to SubQ Snap does the reading.
// Its Decisions endpoint takes a state and a question with named options, and answers with a probability
// for each option. The state is the search, the options are the account's own search results, and the
// probabilities rank them.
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
import { entryId, semanticQuery, withoutContacts, type Keyed } from './search.ts';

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
export const limits = { options: 2500, optionChars: 240, inputChars: 200_000, results: 12, bodyBytes: 1024, timeoutMs: 4000 };
// Which options count as results. Probabilities are shared between the options, so the bar follows how many
// there are: a record has to beat an even split several times over, and stand within reach of the best one.
// Nothing is a result when half the belief or more sits on "no record".
// These are set by reasoning, not yet by measurement against the live model.
export const bar = { none: 0.5, floor: 0.1, chance: 4, ofTop: 0.25 };
// Ceilings on calls to the model, counted in this server instance's memory.
export const caps = { windowMs: 60_000, perClient: 40, perAccount: 120, overall: 240, inFlight: 8, cacheMs: 10 * 60_000, cached: 500 };

const QUESTION = 'match';
const NONE = 'none';
const INSTRUCTIONS = 'A sales rep is searching the research records held for this account. Which record best answers the search? Judge by meaning, not only by shared words.';

// ---------------------------------------------------------------- What the model reads
const clean = (text?: string) => withoutContacts(text ?? '');
function optionText(entry: Target, kind: string) {
  const title = clean(entry.title);
  if (!title) return '';
  const rest = [...new Set([...entry.details, entry.tag, entry.meta].map(clean).filter(Boolean))];
  return [kind + ': ' + title, ...rest].join(' · ').slice(0, limits.optionChars);
}
// The options of one search, and the result each stands for. An option is named r0, r1 and so on, never by
// a record's own key, so what the model returns can only point at a place in `ids`.
// An account with more results than one question holds loses the tail of its largest scope first, such as
// a long org chart. Those rows are still found by the text typed.
export function candidates(index: Indexed) {
  const label = new Map(index.scopes);
  const size: Record<string, number> = {};
  for (const entry of index.entries) size[entry.scope] = (size[entry.scope] ?? 0) + 1;
  const rows = index.entries.map((entry, at) => ({ entry, at })).sort((a, b) => size[a.entry.scope] - size[b.entry.scope] || a.at - b.at);
  const options: Record<string, string> = {};
  const ids: string[] = [];
  let chars = 0;
  for (const { entry } of rows) {
    if (ids.length >= limits.options - 1) break;
    const text = optionText(entry, label.get(entry.scope) ?? entry.scope);
    if (!text) continue;
    if (chars + text.length > limits.inputChars) break;
    chars += text.length;
    options['r' + ids.length] = text;
    ids.push(entryId(entry));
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
export function readAnswer(reply: unknown, ids: string[]): string[] | null {
  const probabilities = (reply as any)?.answers?.[QUESTION]?.probabilities;
  if (!probabilities || typeof probabilities !== 'object' || Array.isArray(probabilities)) return null;
  const share = (name: string) => {
    const p = Object.hasOwn(probabilities, name) ? probabilities[name] : 0;
    return typeof p === 'number' && Number.isFinite(p) && p > 0 ? Math.min(p, 1) : 0;
  };
  if (share(NONE) >= bar.none) return [];
  const scored = ids.map((id, n) => ({ id, p: share('r' + n) })).filter((row) => row.p > 0).sort((a, b) => b.p - a.p);
  if (!scored.length) return [];
  const least = Math.max(Math.min(bar.floor, bar.chance / (ids.length + 1)), bar.ofTop * scored[0].p);
  return scored.filter((row) => row.p >= least).slice(0, limits.results).map((row) => row.id);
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

export type SearchDeps = { key?: string; fetcher?: typeof fetch; guard?: Guard };
// Answers POST <account>/search with `{ ids }`: the names of the account's own results that answer the
// search, the closest first. `load` reads the account the address names, or null when it names none.
// Every failure is a status and a word. The dialog falls back to the matches on the text typed.
export async function answerSearch(request: Request, load: () => Promise<Indexed | null>, deps: SearchDeps = {}): Promise<Response> {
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

  // The same search of the same records has one answer for a while, whoever asks.
  const guard = deps.guard ?? shared;
  const cacheKey = createHash('sha256').update(JSON.stringify([index.base, query.toLowerCase(), options])).digest('hex');
  const held = guard.recall(cacheKey);
  if (held) return reply({ ids: held });
  const client = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
  const wait = guard.admit(client, index.base);
  if (wait) return reply({ error: 'busy' }, 429, { 'retry-after': String(Math.ceil(wait / 1000)) });

  const leave = guard.enter();
  try {
    // Closing the dialog or typing on cancels the request, and that cancels the call to the model.
    const response = await (deps.fetcher ?? fetch)(SUBQ_URL, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify(decisionBody(index, query, options)),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(limits.timeoutMs)]),
    });
    if (!response.ok) {
      // The status is all that is logged: never the key, the search or the records.
      console.error('Semantic search: SubQ answered ' + response.status);
      return response.status === 429 ? reply({ error: 'busy' }, 429, { 'retry-after': '30' }) : reply({ error: 'upstream' }, 502);
    }
    const found = readAnswer(await response.json().catch(() => null), ids);
    if (!found) {
      console.error('Semantic search: SubQ answered in a shape this does not read');
      return reply({ error: 'upstream' }, 502);
    }
    guard.keep(cacheKey, found);
    return reply({ ids: found });
  } catch (error) {
    if (request.signal.aborted) return reply({ error: 'cancelled' }, 499);
    const timedOut = (error as Error)?.name === 'TimeoutError';
    console.error('Semantic search: ' + (timedOut ? 'SubQ did not answer in time' : 'SubQ could not be reached'));
    return reply({ error: timedOut ? 'timeout' : 'upstream' }, timedOut ? 504 : 502);
  } finally {
    leave();
  }
}
