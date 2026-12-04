// The public check of the candidates an account holds. A candidate is an X handle that a provider's
// profile of a published person states and nothing independent confirms (lib/x-authorship.ts). It is
// searched for nothing and makes nobody's post theirs. This is the one thing that can change that: each
// candidate is handed to the corroboration check (lib/x-identity.ts, handed in as `corroborate`), which
// reads public pages for itself, and a candidate it confirms becomes a verified handle that stands on
// the page that confirmed it. The provider that first suggested the handle is kept beside it.
//
// A handle the professional profile lookup once tied to a person (lib/x-discovery.ts) comes here as well
// when that tie no longer holds: the person's name or LinkedIn address changed, a later answer of the
// lookup withdrew it, or it was saved with less than a tie is asked to carry now. It is a candidate like
// any other, held with where it came from, and this check is what can confirm it. One whose tie holds is
// a verified handle and never reaches this check. What the lookup suggests without tying it is checked
// by the lookup's own round and is not kept, so it does not come here.
//
// The signals specialist asks for it through its check_x_candidates tool, for everybody at once.
//
// It asks no provider. Nothing is bought here: no address to look up by, no profile lookup, no second
// copy of a profile from an index. It reads the company's own pages, GitHub and X's own embed service,
// within what the run allows the check (identityLimits), and those reads are kept for the pass. So a
// candidate saved in any run, this one or one long finished, can be checked in any later run, and
// checked again on every refresh, at no provider's cost. A candidate the check does not confirm stays a
// candidate, with why, and is said to be unconfirmed: it is never dropped, and never read as "no handle".
//
// Each candidate is checked once in a run. A check that could not be made says nothing about the handle
// and is made again when the tool is called again, a few times at most.
import { publicUrl, type SignalDeps } from './signals.ts';
import { now, readAccount, startStep, updateAccount, type Account, type Person } from './store.ts';
import { independent } from './x-authorship.ts';
import type { Corroboration, Corroborator } from './x-discovery.ts';
import { candidateHandles, ensureXState, handleOwner, keepHandles, verifiedHandles, xState, type XCandidateCheck, type XHandleCandidate, type XHandleRecord } from './x-signals.ts';

// How many candidates one call checks, how many at once, and how often in a run a check that could not
// be made is made again.
export const candidateLimits = { perCall: 8, together: 3, attempts: 2 };
export type CandidateDeps = SignalDeps & { env?: NodeJS.ProcessEnv; corroborate?: Corroborator };

const open = (account: Account) => account.run.status === 'running' || account.run.status === 'queued';
const noRun = (domain: string) => new Error(`No research run is open for ${domain}. A run starts from the account page’s Research or Refresh button, and this one has already finished.`);
const plural = (count: number, one: string, many = one + 's') => `${count} ${count === 1 ? one : many}`;
const clean = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

// Where one person's check stands in a run, and so what a further call would do about it. The round
// below and the readback of who has been reached (lib/x-coverage.ts) both go by this.
//   due        never made in this run, or it could not be made and may be made again
//   settled    made in this run: confirmed, or not
//   tried_out  it could not be made, as often as a run makes it
export type CandidateStep = 'due' | 'settled' | 'tried_out';
export const candidateStep = (check: XCandidateCheck | undefined, runId: string): CandidateStep =>
  !check || check.runId !== runId ? 'due' : check.outcome !== 'unfinished' ? 'settled' : check.attempts >= candidateLimits.attempts ? 'tried_out' : 'due';

const SENTENCES: Record<XCandidateCheck['outcome'], string> = {
  verified: 'A provider’s profile suggested an X handle, and an independent public page confirms it is theirs.',
  unconfirmed: 'A provider’s profile suggests an X handle for them, and nothing independent and public ties it to them, so it is not used.',
  unfinished: 'A provider’s profile suggests an X handle for them, and the check that could confirm it did not finish.',
};
const NOT_CHECKED = 'A provider’s profile suggests an X handle for them. It has not been checked against public pages in this run, and is not used.';

// The published people who hold a candidate and no verified handle, each with the candidate to check.
// One candidate to a person: a second one waits for the first to be settled.
type Waiting = { person: Person; record: XHandleRecord };
function waiting(account: Account): Waiting[] {
  const verified = new Set(verifiedHandles(account).flatMap((record) => (record.owner === 'person' ? (handleOwner(account, record).key ?? []) : [])));
  const list: Waiting[] = [];
  for (const record of candidateHandles(account)) {
    const key = record.owner === 'person' ? handleOwner(account, record).key : undefined;
    const person = key ? account.people[key] : undefined;
    if (!person?.publishedAt || verified.has(person.key) || list.some((one) => one.person.key === person.key)) continue;
    list.push({ person, record });
  }
  return list;
}

type Result = { key: string; outcome: XCandidateCheck['outcome']; detail: string; candidate?: XHandleCandidate };
// One candidate, handed to the check. What the check says of a refusal is its own fixed sentence, which
// names no account and no handle, and is passed on.
async function checkOne(account: Account, { person, record }: Waiting, deps: CandidateDeps): Promise<Result> {
  const end = (outcome: XCandidateCheck['outcome'], more = ''): Result => ({ key: person.key, outcome, detail: (SENTENCES[outcome] + (more ? ' ' + clean(more).slice(0, 240) : '')).trim() });
  let said: Corroboration;
  try {
    said = await deps.corroborate!(
      { person: { key: person.key, name: person.name, ...(person.title ? { title: person.title } : {}), linkedinUrl: person.linkedinUrl ?? '' }, company: { domain: account.domain, ...(account.identity.name ? { name: account.identity.name } : {}) }, handle: record.handle, profileUrl: 'https://x.com/' + record.handle, hints: [] },
      deps,
    );
  } catch (error) {
    if (deps.signal?.aborted || (error as Error)?.name === 'AbortError') throw error;
    return end('unfinished');
  }
  if (!said?.verified) return said?.transient ? end('unfinished', said.reason) : end('unconfirmed', said?.reason);
  const page = publicUrl(said.anchor?.url);
  const [kind, shown] = [clean(said.anchor?.kind).slice(0, 40), clean(said.anchor?.shown).slice(0, 240)];
  if (!page.ok || !kind || !shown) return end('unconfirmed', 'The check named no public page that ties it to them.');
  const candidate: XHandleCandidate = { handle: record.handle, owner: 'person', person: person.name, evidence: { kind: 'anchor', url: page.url.href, anchor: kind, shown, person: person.key } };
  // A page that is itself a provider's profile is no page of its own.
  if (!independent(candidate, account.people)) return end('unconfirmed', 'The check named no public page that ties it to them.');
  return { ...end('verified'), candidate };
}

// How it stands for everybody who holds a candidate, or whose candidate this run confirmed. A handle is
// in the answer only when it is verified.
type Standing = { key: string; name: string; outcome: XCandidateCheck['outcome'] | 'not_checked'; detail: string; handle?: string; next: 'none' | 'check' };
function standing(account: Account): Standing[] {
  const runId = account.run.id;
  const checks = new Map((xState(account).checks ?? []).map((check) => [check.key, check]));
  const list: Standing[] = waiting(account).map(({ person }) => {
    const check = checks.get(person.key);
    const step = candidateStep(check, runId);
    // Somebody who still holds only a candidate was not confirmed, whatever an earlier check ended with.
    const made = check && check.runId === runId && check.outcome !== 'verified' ? check : undefined;
    return {
      key: person.key,
      name: person.name,
      outcome: made ? made.outcome : 'not_checked',
      detail: made ? made.detail + (step === 'tried_out' ? ' It has been tried as often as it will be in this run.' : '') : NOT_CHECKED,
      next: step === 'due' ? 'check' : 'none',
    };
  });
  // Whoever this run's check confirmed now holds the handle as verified.
  for (const check of checks.values()) {
    if (check.runId !== runId || check.outcome !== 'verified' || list.some((one) => one.key === check.key)) continue;
    const person = account.people[check.key];
    const held = verifiedHandles(account).find((record) => record.owner === 'person' && handleOwner(account, record).key === check.key);
    if (person?.publishedAt && held) list.push({ key: person.key, name: person.name, outcome: 'verified', detail: check.detail, handle: held.handle, next: 'none' });
  }
  return list;
}

// Checks every candidate that is due against public pages, and returns how it stands for each person. A
// call with nobody due asks nothing and writes nothing.
export async function checkCandidates(domain: string, deps: CandidateDeps) {
  const account = await readAccount(domain);
  if (!account || !open(account)) throw noRun(domain);
  const runId = account.run.id;
  const due = (record: Account) => {
    const checks = new Map((xState(record).checks ?? []).map((check) => [check.key, check]));
    return waiting(record).filter((one) => candidateStep(checks.get(one.person.key), record.run.id) === 'due');
  };
  const report = (record: Account, status: 'done' | 'nothing_to_do' | 'unavailable', note: string, more: Record<string, unknown> = {}) => ({ status, people: standing(record), note, ...more });
  const wanted = due(account).slice(0, candidateLimits.perCall);
  if (!wanted.length)
    return report(account, 'nothing_to_do', 'Nobody holds a candidate that is still to be checked in this run, and nothing was read by this call. A person whose candidate was not confirmed stays without a handle: say so by name, and never as a sign that they do not post.');
  if (!deps.corroborate) return report(account, 'unavailable', 'This server has no check that could confirm a candidate. Nobody was checked, which says nothing about whose any handle is.');

  const done = await startStep(domain, `Check ${plural(wanted.length, 'suggested X handle')} against public pages`, 'Public sources');
  try {
    const results: Result[] = [];
    for (let start = 0; start < wanted.length; start += candidateLimits.together) results.push(...(await Promise.all(wanted.slice(start, start + candidateLimits.together).map((one) => checkOne(account, one, deps)))));
    // Set afresh each time the change is applied, as any change that reports to its caller must be.
    const kept: { refused: { handle: string; reason: string }[] } = { refused: [] };
    const after = await updateAccount(domain, (a) => {
      if (!open(a) || a.run.id !== runId) throw noRun(domain);
      const state = ensureXState(a);
      kept.refused = keepHandles(a, results.flatMap((result) => (result.candidate ? [result.candidate] : []))).refused;
      const at = now();
      const before = new Map((state.checks ?? []).map((check) => [check.key, check]));
      const fresh: XCandidateCheck[] = results.map(({ candidate, ...result }) => {
        const last = before.get(result.key);
        const attempts = last && last.runId === runId ? last.attempts + 1 : 1;
        // A handle that came to be held as somebody else's while the check ran stays theirs.
        const refused = candidate && kept.refused.some((one) => one.handle === candidate.handle);
        return refused ? { key: result.key, outcome: 'unconfirmed', detail: SENTENCES.unconfirmed + ' The handle is held on this account as somebody else’s.', runId, at, attempts } : { ...result, runId, at, attempts };
      });
      state.checks = [...(state.checks ?? []).filter((check) => !fresh.some((one) => one.key === check.key)), ...fresh].slice(-200);
    });
    const ended = standing(after).filter((one) => wanted.some((asked) => asked.person.key === one.key));
    const count = (outcome: Standing['outcome']) => ended.filter((one) => one.outcome === outcome).length;
    await done('done', `${count('verified')} confirmed, ${count('unconfirmed')} not confirmed, ${count('unfinished')} left open`);
    return report(
      after,
      'done',
      'A person with a `handle` here is verified and can be searched with search_x_posts. Anybody else holds a candidate that is not confirmed: it is not searched, no post is theirs on its word, and they are a gap to say by name, never a sign that they do not post. Nothing was bought to make this check, and it is made again on the next run.',
      { asked: wanted.map((one) => one.person.key) },
    );
  } catch (error) {
    await done('failed', 'The check was stopped.').catch(() => {});
    throw error;
  }
}

// Activity text for a finished round. It reads the value as it comes.
export function candidateLabel(value: unknown) {
  const result = (value ?? {}) as { status?: unknown; people?: unknown; asked?: unknown };
  const people: { outcome?: unknown }[] = Array.isArray(result.people) ? result.people : [];
  if (result.status === 'done') return `${plural(Array.isArray(result.asked) ? result.asked.length : 0, 'candidate')} checked, ${people.filter((person) => person?.outcome === 'verified').length} confirmed`;
  if (result.status === 'unavailable') return 'The public check is unavailable';
  return 'No candidate left to check';
}
