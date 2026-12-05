// What a draft asked for from one signal is bound to: the finding, as it read when the draft was asked
// for, and the person it is to.
//
// This file is kept word for word in apps/agent/lib and apps/web/lib, and a test in apps/agent holds the
// two copies identical (test/signal-draft.test.mjs). The two apps are deployed apart and share no package.
// The page works out the key for the signal a rep pressed “Draft outreach” on, the agent works it out
// again from its own read of the record, and a saved version is that signal's only while the two agree.
// Change it in one copy and the other with it.
//
// A rep can ask for a draft from any signal on the page, not only the one the account recommends. Such a
// draft is scoped by this key, as a draft for a recommendation is scoped by the recommendation's own
// (recommendationKey in apps/agent/lib/signals.ts). It is saved in the same field of a version and of a
// request, so everything that keeps one recommendation's drafts apart from another's keeps a signal's
// apart too: a version written for one signal is never read as the draft for another signal, for a
// recommendation, or for the person in general, and none of those is read as its.
//
// The key holds three things and no copy:
//
//   signal    the finding's id
//   person    who the draft is to
//   revision  what the finding says and rests on: its title, its summary, what it leaves open, its date,
//             whether it is resolved, its team, and each source's address, passage and date, in order.
//             That is everything a draft may be written from and checked against. When any of it changes
//             the key changes, so a version written from the earlier wording or the earlier sources is no
//             longer this signal's draft. When a refresh confirms the finding as it was, the key is the
//             same and the version stands: when it was read, and by which run, are not part of it, and
//             neither is how long it was judged worth raising, which is read on the day and not written.
//
// A recommendation's key is the JSON of a list and this is the JSON of an object, so neither is ever read
// as the other.
import { createHash } from 'node:crypto';

// What the rule reads of a finding. Both apps' own finding types fit it.
export type DraftedFinding = {
  id: string;
  title: string;
  summary: string;
  unknown?: string;
  date?: string;
  state?: string;
  team?: string;
  sources: { canonical: string; passage: string; date?: string }[];
};
export type SignalScope = { signal: string; person: string; revision: string };

export const findingRevision = (finding: DraftedFinding): string =>
  createHash('sha256')
    .update(JSON.stringify([finding.title, finding.summary, finding.unknown ?? '', finding.date ?? '', finding.state ?? '', finding.team ?? '', finding.sources.map((source) => [source.canonical, source.passage, source.date ?? ''])]))
    .digest('hex');

export const signalDraftKey = (finding: DraftedFinding, person: string): string => JSON.stringify({ signal: finding.id, person, revision: findingRevision(finding) } satisfies SignalScope);

// The signal a saved key names, or nothing when the key is a recommendation's or is not a key at all.
export function signalScope(key: unknown): SignalScope | undefined {
  if (typeof key !== 'string' || !key.startsWith('{')) return undefined;
  try {
    const read = JSON.parse(key) as Partial<SignalScope> | null;
    return read && typeof read.signal === 'string' && typeof read.person === 'string' && typeof read.revision === 'string' ? { signal: read.signal, person: read.person, revision: read.revision } : undefined;
  } catch {
    return undefined;
  }
}
