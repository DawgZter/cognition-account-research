// The order account search shows its results in. It holds no fixture, so the dialog in the browser and the
// tests share it: the first row it returns is the row the dialog highlights and the one Enter opens.
// `details` are the lines a row shows under its title as it stands. `more` is text the row shows only
// where it holds the search: what a signal's sources add up to, or the whole of a post beyond the
// passage it is cited for. Both are searched, so every match is text a row can show and mark.
export type Ranked = { scope: string; title: string; details: string[]; more?: string[] };
export const searchTexts = (entry: Ranked): string[] => (entry.more?.length ? [...entry.details, ...entry.more] : entry.details);

// How well an entry answers a search: its exact title, a title that starts with it, a title that holds it,
// then text under the title. -1 is no match.
export function searchRank(entry: Ranked, needle: string) {
  if (!needle) return 0;
  const title = entry.title.toLowerCase();
  if (title === needle) return 0;
  if (title.startsWith(needle)) return 1;
  if (title.includes(needle)) return 2;
  return searchTexts(entry).some((text) => text.toLowerCase().includes(needle)) ? 3 : -1;
}

// ---------------------------------------------------------------- What a row shows
// `needle` is the search as the dialog holds it: trimmed and in lower case.
// The line under a row's title: the first of its texts that holds the search, and otherwise its own
// first line, which is also what a row found by meaning or by its title shows.
export const shownDetail = (entry: Ranked, needle: string): string | undefined =>
  (needle ? searchTexts(entry).find((text) => text.toLowerCase().includes(needle)) : undefined) ?? entry.details[0];
// The stretch of a long text a row has room for. It starts a few words before the first place the text
// holds the search, so the match is on screen, and otherwise at the start. It is cut at a word, never
// inside the match, and marked where it is cut. A source's passage or a whole post can run to a
// thousand characters, and a row shows one line of it.
export const SNIPPET = 180;
export function snippet(text: string, needle = '', max = SNIPPET): string {
  const at = needle ? text.toLowerCase().indexOf(needle) : -1;
  const end = at < 0 ? 0 : at + needle.length;
  const from = at < 36 ? 0 : text.lastIndexOf(' ', at - 20) + 1;
  const to = Math.max(from + max, end);
  if (to >= text.length) return (from ? '…' : '') + text.slice(from);
  const space = text.lastIndexOf(' ', to);
  return (from ? '…' : '') + text.slice(from, space > Math.max(from, end) ? space : to) + '…';
}

// Matches stay grouped by scope. The group holding the best match comes first, so a record's exact title is
// the first row, and groups that tie keep the order of `scopes`. Inside a group the better matches lead.
// `near` breaks a tie between rows of one rank: it is 0 for a match on the text typed, and a row's place in
// the semantic answer for a row that answer adds.
type Row<T> = { entry: T; at: number; rank: number; near: number };
function grouped<T extends Ranked>(rows: Row<T>[], scopes: string[]): T[] {
  const best: Record<string, [number, number]> = {};
  for (const { entry, rank, near } of rows) {
    const held = best[entry.scope];
    if (!held || rank < held[0] || (rank === held[0] && near < held[1])) best[entry.scope] = [rank, near];
  }
  const place = (scope: string) => (scopes.includes(scope) ? scopes.indexOf(scope) : scopes.length);
  // A scope outside `scopes` still stays together, after the known ones.
  const group = (a: string, b: string) => best[a][0] - best[b][0] || best[a][1] - best[b][1] || place(a) - place(b) || a.localeCompare(b);
  return rows.sort((a, b) => group(a.entry.scope, b.entry.scope) || a.rank - b.rank || a.near - b.near || a.at - b.at).map((row) => row.entry);
}
export function searchOrder<T extends Ranked>(entries: T[], query: string, scopes: string[]): T[] {
  const needle = query.trim().toLowerCase();
  return grouped(
    entries.map((entry, at) => ({ entry, at, rank: searchRank(entry, needle), near: 0 })).filter((row) => row.rank >= 0),
    scopes,
  );
}

// ---------------------------------------------------------------- Semantic search
// What a result is called between the browser and the server. The server answers a semantic search with
// these names and nothing else, so every row the dialog shows, and every address it opens, is one the page
// was rendered with.
export type Keyed = Ranked & { key: string };
export const entryId = (entry: { scope: string; key: string }) => entry.scope + ':' + entry.key;

// The list once a semantic answer has arrived. `related` is that answer: entry ids, the closest first.
// Rows that hold the text typed keep the exact order `searchOrder` gives them, so nothing already on screen
// moves when the answer lands. The rows the answer adds follow: after the typed matches of their own scope,
// and in scopes of their own after every scope that holds a typed match, the scope with the closest row first.
const RELATED = 4;
export function semanticOrder<T extends Keyed>(entries: T[], query: string, scopes: string[], related: readonly string[]): T[] {
  const needle = query.trim().toLowerCase();
  const nearness = new Map<string, number>();
  related.forEach((id, at) => nearness.has(id) || nearness.set(id, at));
  const rows: Row<T>[] = [];
  entries.forEach((entry, at) => {
    const rank = searchRank(entry, needle);
    if (rank >= 0) return void rows.push({ entry, at, rank, near: 0 });
    const near = nearness.get(entryId(entry));
    if (near != null) rows.push({ entry, at, rank: RELATED, near });
  });
  return grouped(rows, scopes);
}

// A private contact as text: an email address, or a run of digits long enough to be a phone number. Nothing
// that reads as one is sent to the model, in a record or in what was typed.
const EMAIL = /[^\s@<>()[\],;:"']+@[^\s@<>()[\],;:"']+\.[^\s@<>()[\],;:"']+/g;
const DIGIT_RUN = /\+?\(?\d[\d\s().-]{6,}\d/g;
const isPhone = (run: string) => run.replace(/\D/g, '').length >= 9;
export const holdsContact = (text: string) => (text.match(EMAIL)?.length ?? 0) > 0 || (text.match(DIGIT_RUN) ?? []).some(isPhone);
// Taking one out can bring two runs of digits together, so the text is read again until none is left.
export function withoutContacts(text: string): string {
  const left = text
    .replace(EMAIL, ' ')
    .replace(DIGIT_RUN, (run) => (isPhone(run) ? ' ' : run))
    .replace(/\s+/g, ' ')
    .trim();
  return holdsContact(left) ? withoutContacts(left) : left;
}

// How long one semantic search may take, set here once for the server and the browser, which have to agree.
// The server has `serverMs` from the moment a request arrives: reading the account and waiting on the model
// both come out of it. The browser waits `browserMs`, which is longer by what it takes a request to reach a
// server that may first have to start, and the answer to come back. So the browser never gives up on an
// answer the server still has time to give, and never waits on a server that has already given up.
// A search route's `maxDuration`, in seconds, is set above `serverMs`: the platform ends a request there.
// The matches on the text typed never wait on any of this. They are found in the browser as each key is pressed.
// The server's time is set from what the model was measured to take, with room over it: on 9 Dec 2026 it
// answered two searches of an account of 123 options in 16.5 and 17.6 seconds, both rightly. A larger
// account has not been measured, and one that takes longer than this is told it ran out of time.
export const semanticDeadline = { serverMs: 25_000, browserMs: 28_000 };

// The search to ask the model, or '' when it is not worth a call: too short to mean anything, too long to be
// a search, a private contact, or the exact title of a record, which the typed match already leads with.
// The browser decides with it before asking and the server decides again before calling, so neither a
// keystroke nor a hand-written request reaches the model with one of these.
export const semanticLimits = { min: 3, max: 160 };
export function semanticQuery(query: string, entries: Ranked[] = []): string {
  const asked = query.replace(/\s+/g, ' ').trim();
  if (asked.length < semanticLimits.min || asked.length > semanticLimits.max) return '';
  if ((asked.match(/\p{L}/gu)?.length ?? 0) < semanticLimits.min || holdsContact(asked)) return '';
  const needle = asked.toLowerCase();
  return entries.some((entry) => entry.title.toLowerCase() === needle) ? '' : asked;
}
