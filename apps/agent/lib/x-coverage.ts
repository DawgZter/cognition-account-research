// Where each published person of the buying group stands on X in the run as it is now. It reads the
// account record, asks nothing and spends nothing. finish_signals hands it to the signals specialist and
// review_account to the account agent, as `buyingGroupOnX`.
//
// A person is published by another specialist while the signals research works, so somebody can be
// published after the last lookup or the last survey was made. This is how that is seen.
//
// Four things are told apart for each person, because having one says nothing about the others:
//
//   handle          whether a verified X handle is held for them: one that stands on a page this server
//                   read for itself, or on a profile lookup whose tie to them holds for the name and the
//                   LinkedIn address the account holds for them now (lib/x-authorship.ts). A handle a
//                   provider's profile states is not one, and neither is one a lookup tied once whose tie
//                   no longer holds: both are candidates
//   handleLookup    for a person with no handle: `candidate` when a provider's profile states one that
//                   nothing independent has confirmed, and otherwise whether a provider's profile of them
//                   was asked for a handle in this run (attachGroupProfiles in lib/x-signals.ts). A
//                   candidate is searched for nothing. `candidatesUnchecked` names whoever holds one that
//                   the public check has not yet been made for in this run (lib/x-candidates.ts)
//   discovery       the separate professional profile lookup every published person passes through, a
//                   search for an address to look up by and then the lookup itself (lib/x-discovery.ts).
//                   It is owed to a person who already has a verified handle exactly as it is to one who
//                   has none. A verified handle, or a provider's profile, is not this lookup having been
//                   made, and is never read as that
//   postsRead       whether a survey of this run read a handle of theirs: posts came back, or xAI's
//                   answer showed a search behind it and none did
//
// A survey can also end with xAI answering with no post and nothing to show that X was searched
// (lib/x-signals.ts). That person was asked for and was not read, so `postsRead` is false and they carry
// `postsUnconfirmed`. They are listed under `postsUnconfirmed` and never under `postsNotRead`: that list
// is of people a further survey would read, and the answer for this person is kept for the run and is
// not asked for again. Listing them there would only send a caller to pay for nothing.
//
// `discovery` goes by the lookup's own rules (discoveryStep), so this never says something the lookup
// would not: an outcome counts only while it stands, which is a month, and one that did not finish is
// never read as made. What a person is listed under is only ever something this server could still do in
// this run. A lookup it is not set up to make is owed to nobody, and one the run has no allowance left
// for, or has tried as often as it will, is listed as still open, never as done.
import { crustStatus } from './crust-signals.ts';
import type { Account, Run } from './store.ts';
import { candidateStep } from './x-candidates.ts';
import { discoveryAllowance, discoveryStep, profileLookupStatus } from './x-discovery.ts';
import { xSearchStatus } from './x-search.ts';
import { candidatePeople, handleOwner, surveyedHandles, verifiedHandles, xState, type SurveyOwed } from './x-signals.ts';

//   done            an outcome that stands
//   not_made        never made, made too long ago to stand, or left unfinished by an earlier run
//   retry_by_name   it did not finish in this run, and is tried again when the person is named
//   left_open       it did not finish in this run and has been tried as often as the run will
//   not_configured  this server is not set up to make it, and nothing stands from a server that was
export type XReach = {
  key: string;
  name: string;
  handle: boolean;
  handleLookup: 'has_handle' | 'candidate' | 'asked' | 'not_asked';
  discovery: 'done' | 'not_made' | 'retry_by_name' | 'left_open' | 'not_configured';
  postsRead: boolean;
  // Present when no handle of theirs was read and a survey of this run asked for one and got an answer
  // that showed no search behind it.
  postsUnconfirmed?: true;
};
type Lookups = Run['lookups'] & { xProfileLookups?: number };

// The verified handles held for each person, by their key, in lower case. Only a handle that stands on
// independent evidence is somebody's. A candidate is counted apart.
function ownHandles(account: Account) {
  const own = new Map<string, string[]>();
  for (const record of verifiedHandles(account)) {
    const key = record.owner === 'person' ? handleOwner(account, record).key : undefined;
    if (key) own.set(key, [...(own.get(key) ?? []), record.handle.toLowerCase()]);
  }
  return own;
}

// The published people a survey of this run is still owed, for whom the search keeps a request back
// (searchOnce in lib/x-signals.ts): a question may not spend what is left for reading them. It is read
// from the standing below and adds nothing to it. Two kinds of people are owed one:
//   whoever holds a verified handle that no survey of this run has asked for
//   whoever holds none, while something this server can still do in this run could give them one: the
//   professional profile lookup, which can tie a handle to them, or the public check of a candidate
// So a person whose handle is verified late in a run still has a request to be read with. Nobody is
// owed one for a step that is closed: a lookup this server is not set up to make, one the run has no
// room left for or will not try again, and a survey already answered, confirmed or not. On a server
// that cannot search X nobody is owed anything.
export function surveysOwed(account: Account, env: NodeJS.ProcessEnv = process.env): SurveyOwed[] {
  if (!xSearchStatus(env).ready) return [];
  const on = groupOnX(account, env);
  const own = ownHandles(account);
  const pending = new Set([...on.discoveryNotMade, ...on.discoveryRetryable.map((person) => person.name), ...on.candidatesUnchecked]);
  return on.people.filter((person) => (person.handle ? !person.postsRead && !person.postsUnconfirmed : pending.has(person.name))).map((person) => ({ key: person.key, name: person.name, handles: own.get(person.key) ?? [] }));
}

export function groupOnX(account: Account, env: NodeJS.ProcessEnv = process.env) {
  const state = xState(account);
  const runId = account.run.id;
  const own = ownHandles(account);
  const candidates = new Set(candidatePeople(account).map((person) => person.key));
  const checked = new Map((state.checks ?? []).map((check) => [check.key, check]));
  // A request the provider did not answer is not a lookup that was made.
  const profiled = new Set((state.profiles ?? []).filter((lookup) => lookup.runId === runId && !lookup.unfinished).map((lookup) => lookup.key));
  const discovered = new Map((state.discovery ?? []).map((entry) => [entry.key, entry]));
  // A survey saved for a handle is not by itself a handle that was read: the survey's own rule says which
  // it is, so an answer that showed no search behind it is kept apart here exactly as it is there.
  const { read, unconfirmed } = surveyedHandles(account);
  const configured = profileLookupStatus(env).ready;
  const people: XReach[] = Object.values(account.people)
    .filter((person) => person.publishedAt)
    .map((person): XReach => {
      const handles = own.get(person.key) ?? [];
      const step = discoveryStep(discovered.get(person.key), runId);
      const postsRead = handles.some((handle) => read.has(handle));
      return {
        key: person.key,
        name: person.name,
        handle: handles.length > 0,
        handleLookup: handles.length ? 'has_handle' : candidates.has(person.key) ? 'candidate' : profiled.has(person.key) ? 'asked' : 'not_asked',
        // An outcome that stands is theirs whichever server made it. Anything else is owed only by a
        // server that can make the lookup.
        discovery: step === 'settled' ? 'done' : !configured ? 'not_configured' : step === 'lookup' ? 'not_made' : step === 'tried_out' ? 'left_open' : 'retry_by_name',
        postsRead,
        ...(!postsRead && handles.some((handle) => unconfirmed.has(handle)) ? { postsUnconfirmed: true as const } : {}),
      };
    });

  // The run allows lookups for so many people, a retry among them. Whoever it has no room left for is
  // still open: the people never looked up are counted first, since a retry is the caller's choice.
  const allowed = discoveryAllowance(env);
  const used = (account.run.lookups as Lookups).xProfileLookups ?? 0;
  const left = Math.max(0, allowed - used);
  let room = left;
  const discoveryNotMade: string[] = [];
  const discoveryRetryable: { key: string; name: string }[] = [];
  const discoveryStillOpen: { name: string; why: string }[] = [];
  const noRoom = `This run allows profile lookups for ${allowed} ${allowed === 1 ? 'person' : 'people'} and has none left for them.`;
  for (const person of people.filter((one) => one.discovery === 'not_made')) {
    if (room-- > 0) discoveryNotMade.push(person.name);
    else discoveryStillOpen.push({ name: person.name, why: noRoom });
  }
  for (const person of people.filter((one) => one.discovery === 'retry_by_name')) {
    if (room-- > 0) discoveryRetryable.push({ key: person.key, name: person.name });
    else discoveryStillOpen.push({ name: person.name, why: 'Their lookup did not finish. ' + noRoom });
  }
  for (const person of people.filter((one) => one.discovery === 'left_open')) discoveryStillOpen.push({ name: person.name, why: 'Their lookup did not finish, and it has been tried as often as it will be in this run.' });

  const handleNotLookedUp = crustStatus(env).ready ? people.filter((person) => person.handleLookup === 'not_asked').map((person) => person.name) : [];
  // Whoever holds a candidate that the public check could still be made for in this run. The check asks
  // no provider, so it is owed whatever this server is set up to buy.
  const candidatesUnchecked = people.filter((person) => person.handleLookup === 'candidate' && candidateStep(checked.get(person.key), runId) === 'due').map((person) => person.name);
  // Somebody whose survey came back unconfirmed is not somebody a further survey would read: the answer
  // is kept and handed back. They are named by themselves, whatever this server is set up to do.
  const postsNotRead = xSearchStatus(env).ready ? people.filter((person) => person.handle && !person.postsRead && !person.postsUnconfirmed).map((person) => person.name) : [];
  const postsUnconfirmed = people.filter((person) => person.postsUnconfirmed).map((person) => person.name);
  const said = [
    handleNotLookedUp.length ? `Published with no verified handle, and no provider’s profile of them has been asked for one in this run: ${handleNotLookedUp.join(', ')}. find_x_handles asks.` : '',
    candidatesUnchecked.length
      ? `A provider’s profile states an X handle for them, which nothing independent has confirmed, and it has not been checked against public pages in this run: ${candidatesUnchecked.join(', ')}. It is a candidate, not a handle: check_x_candidates makes the check, at no provider’s cost. Until it confirms one, their posts are not read and nothing is theirs on its word.`
      : '',
    discoveryNotMade.length
      ? `Not yet put through the separate professional profile lookup, or put through it too long ago for the outcome to stand: ${discoveryNotMade.join(', ')}. A verified handle does not stand in for it. discover_x_profiles makes it for them by itself.`
      : '',
    discoveryRetryable.length ? `Their professional profile lookup did not finish in this run: ${discoveryRetryable.map((person) => person.name).join(', ')}. discover_x_profiles tries again for a person whose key is given in \`retry\`.` : '',
    discoveryStillOpen.length ? `Their professional profile lookup is still open and cannot be finished in this run: ${discoveryStillOpen.map((person) => person.name).join(', ')}. Say so. It was not made, and it is not a sign that they have no profile.` : '',
    postsNotRead.length ? `With a verified handle whose posts no survey of this run has read: ${postsNotRead.join(', ')}. search_x_posts with no \`query\` reads only the accounts it has not read.` : '',
    postsUnconfirmed.length
      ? `Asked for in a survey of this run, where xAI answered with no post and nothing in its answer showed that X was searched: ${postsUnconfirmed.join(', ')}. Their posts are not confirmed as read, and that is not a sign that they have not posted. The answer is kept and is not asked for again in this run, so there is nothing to call for them: say so by name.`
      : '',
  ].filter(Boolean);
  return {
    people,
    handleNotLookedUp,
    candidatesUnchecked,
    discoveryNotMade,
    discoveryRetryable,
    discoveryStillOpen,
    postsNotRead,
    postsUnconfirmed,
    // Whether this server makes the professional profile lookup at all, and what the run has left for it.
    // Where it does not, the lookup is owed to nobody and nobody is listed for it.
    discoveryPass: { configured, allowance: { allowed, used, left } },
    ...(said.length ? { note: said.join(' ') } : {}),
  };
}
