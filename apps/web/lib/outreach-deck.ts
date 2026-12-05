// The overview's Recommended outreach block shows its recommendations one at a time, the strongest first.
// This is what the block and its pager agree on, kept apart from any account's data so the pager, which
// runs in the browser (components/outreach-client.tsx), can read it too.

// The recommended one and at most four kept beside it. The agent records no more (OUTREACH_OPTIONS_MOST in
// apps/agent/lib/signals.ts), and a record that holds more shows its first five.
export const OUTREACH_MOST = 5;

// Where the block opens: on the recommendation for the person whose record is open, so a link to that
// person shows what is recommended for them, and otherwise on the first.
export const deckStart = (people: string[], selected?: string): number => Math.max(0, selected ? people.indexOf(selected) : 0);

// One step from a position. The list is ranked, so it stops at each end and never wraps round.
export const deckStep = (at: number, count: number, by: -1 | 1): number => Math.min(Math.max(at + by, 0), Math.max(count - 1, 0));

// Where a recommendation stands, as the pager shows it and as each one is named to a screen reader.
export const deckPlace = (at: number, count: number): string => `${at + 1} of ${count}`;

// ---------------------------------------------------------------- What the popup asks its route
// “Draft outreach” reads and asks through one route under the account (lib/outreach.ts). What it sends is
// said here, apart from the popup, so it can be read without a browser. A request names the person the
// draft is to and nothing more: that is the draft for the outreach the account recommends for them. One
// made from a signal names that signal as well, and is then that signal's draft and no other. Nothing
// else is ever sent: no note, no copy and no key.
export const draftReadHref = (href: string, person: string, signal?: string): string => href + '?person=' + encodeURIComponent(person) + (signal ? '&signal=' + encodeURIComponent(signal) : '');
export const draftAsk = (person: string, signal?: string): { person: string; signal?: string } => ({ person, ...(signal ? { signal } : {}) });
// Whether an answer is the one that was asked for. An answer for a signal says which signal it is for.
// One that does not name it back is some other draft, such as the person's recommended one from a server
// that does not know the question, and is not shown as the signal's.
export const draftAnswers = (body: unknown, signal?: string): boolean => Boolean(body) && typeof body === 'object' && (!signal || (body as { signal?: unknown }).signal === signal);
