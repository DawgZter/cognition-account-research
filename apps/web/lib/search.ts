// The order account search shows its results in. It holds no fixture, so the dialog in the browser and the
// tests share it: the first row it returns is the row the dialog highlights and the one Enter opens.
export type Ranked = { scope: string; title: string; details: string[] };

// How well an entry answers a search: its exact title, a title that starts with it, a title that holds it,
// then text under the title. -1 is no match.
export function searchRank(entry: Ranked, needle: string) {
  if (!needle) return 0;
  const title = entry.title.toLowerCase();
  if (title === needle) return 0;
  if (title.startsWith(needle)) return 1;
  if (title.includes(needle)) return 2;
  return entry.details.some((text) => text.toLowerCase().includes(needle)) ? 3 : -1;
}

// Matches stay grouped by scope. The group holding the best match comes first, so a record's exact title is
// the first row, and groups that tie keep the order of `scopes`. Inside a group the better matches lead.
export function searchOrder<T extends Ranked>(entries: T[], query: string, scopes: string[]): T[] {
  const needle = query.trim().toLowerCase();
  const ranked = entries.map((entry, at) => ({ entry, at, rank: searchRank(entry, needle) })).filter((row) => row.rank >= 0);
  const best: Record<string, number> = {};
  for (const { entry, rank } of ranked) best[entry.scope] = Math.min(best[entry.scope] ?? rank, rank);
  const place = (scope: string) => (scopes.includes(scope) ? scopes.indexOf(scope) : scopes.length);
  // A scope outside `scopes` still stays together, after the known ones.
  const group = (a: string, b: string) => best[a] - best[b] || place(a) - place(b) || a.localeCompare(b);
  return ranked.sort((a, b) => group(a.entry.scope, b.entry.scope) || a.rank - b.rank || a.at - b.at).map((row) => row.entry);
}
