// The research operations. Agent tools and the scripted pass both call these, so every path records
// the same evidence in the same way. Each operation writes to the account as soon as its lookup settles.
//
// An operation does what its caller asked for and starts nothing else. Reading the roster reads the
// roster: the reporting tree, the photos a people list arrives with, the photo pass over the rows, the
// contact card of a published person and the portrait on it are each their own operation, behind a tool
// the agent chooses to call (or a step the scripted pass lists). Nothing is launched when a turn ends,
// and recording a pass's outcome looks nothing up. What a run may spend is counted on the run, whoever
// asks: see contactAllowance, portraitAllowance and orgPhotoBudget.
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { deployed, playRef, ProviderError, runPlay } from './deepline.ts';
import { enrichPhoto, orgPhotoCounts, orgPhotoPassAlive, orgPhotoWork, portraitAllowance, reconcileRowPortraits, saveListedPhotos, startOrgPhotoPass } from './photos.ts';
import { companyPeople, nonEmployee, type PeopleResult } from './people.ts';
import { sameSite } from './domain.ts';
import { baselineSearches, contactOrder, needsEvidence, roleFromTitle, scriptedContext } from './roles.ts';
import { placeLead, SEMANTIC_MAX_RESULTS, SEMANTIC_SOURCE, semanticLeads, semanticQuery, semanticSearchAllowance } from './semantic-people.ts';
import { firstContact, ownPostsReadback, rankingReadback, REEVALUATION_OPEN_MS, reevaluating, settleSignals, signalsReadback, standingOptions, standingOutreach } from './signals.ts';
import { emptyAccount, listDomains, now, readAccount, startStep, updateAccount, type Account, type BuyingRole, type ContactField, type Coverage, type OrgProvider, type OrgTree, type Person, type Run, type SemanticLead } from './store.ts';
import { fetchOrgTree, orgTreeEndpoint, THE_ORG_SOURCE, theOrgRetry, theOrgStatus, type OrgTreeResult } from './theorg.ts';
import { groupOnX } from './x-coverage.ts';
import { orgChart } from './zoominfo.ts';

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
// Providers report misses as codes such as no_email_found. Shown to a rep, they read as words.
const reason = (value: unknown) => text(value)?.replaceAll('_', ' ');
const list = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())) : []);
const slug = (value: string) => value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const nameKey = (first: string, last: string) => slug(first + ' ' + last);
const failure = (error: unknown) => (error instanceof ProviderError ? error.message : 'Lookup failed: ' + String((error as Error)?.message ?? error).slice(0, 200));
const rethrowAbort = (error: unknown) => {
  if ((error as Error)?.name === 'AbortError') throw error;
};
const published = (account: Account) => Object.values(account.people).filter((person) => person.publishedAt);
// Paid contact lookups one run may start. The defaults cover a whole buying group, which is five to eight
// people from the agent and at most twelve from the scripted pass: a work email and a phone for each.
export const contactAllowance = (field: 'email' | 'phone', env: NodeJS.ProcessEnv = process.env) => {
  const value = Number(env[field === 'email' ? 'RESEARCH_MAX_EMAIL_LOOKUPS' : 'RESEARCH_MAX_PHONE_LOOKUPS']);
  return env[field === 'email' ? 'RESEARCH_MAX_EMAIL_LOOKUPS' : 'RESEARCH_MAX_PHONE_LOOKUPS'] !== undefined && Number.isInteger(value) && value >= 0 ? value : 12;
};

// ---------------------------------------------------------------- Runs
const isOpen = (run: Run) => run.status === 'running' || run.status === 'queued';
// Closes the run however it ended. A lookup that never ran is shown as not looked up, never as still pending.
function closeRun(account: Account, status: Run['status'], details: { error?: string; summary?: string } = {}) {
  const run = account.run;
  Object.assign(run, { status, finishedAt: now(), ...(details.error ? { error: details.error } : {}), ...(details.summary ? { summary: details.summary } : {}) });
  const ended = status === 'completed' ? 'This run ended before the lookup ran.' : 'The run stopped before this lookup ran.';
  for (const step of run.steps) if (step.status === 'running') Object.assign(step, { status: 'failed', detail: step.detail ?? ended });
  for (const person of published(account))
    for (const field of [person.email, person.phone]) if (field.status === 'pending') Object.assign(field, { status: 'skipped', detail: 'Not looked up in this run.' });
  if (account.identity.status === 'pending') Object.assign(account.identity, { status: 'error', detail: ended, checkedAt: now() });
  if (account.orgChart.status === 'pending') Object.assign(account.orgChart, { status: 'error', detail: ended, checkedAt: now() });
  if (account.orgTree?.status === 'pending') Object.assign(account.orgTree, { status: 'error', detail: ended, triedAt: now() });
  // Signals research that never recorded its outcome keeps what it published and reads as stopped.
  settleSignals(account, status === 'completed' ? 'The run ended before the signals research recorded its outcome.' : 'The run stopped before the signals research finished.');
  account.history.unshift({ id: run.id, kind: run.kind, status: run.status, mode: run.mode, model: run.model, startedAt: run.startedAt, finishedAt: run.finishedAt, error: run.error });
  account.history = account.history.slice(0, 20);
}
// `held` is there when nothing was admitted because a re-evaluation is open for the account: its id, and
// the moment it stops being open whether or not its turn reports an end. `run` is then the last run, closed.
export type Admission = { admitted: true; run: Run } | { admitted: false; run: Run; held?: { reevaluation: string; until: string } };
// Decides whether a new run may start and starts it, in one step under the account's lock. Two requests
// for the same domain cannot both be admitted: the second sees the first one's open run and joins it.
// An open run that has written nothing for staleMs is treated as stopped and replaced.
//
// No run starts while a re-evaluation is open (lib/reevaluate.ts). A re-evaluation refuses to open while
// research is, and this is the other half of that, decided in the same step as the admission: its turn
// records the recommendation as a re-evaluation of the saved record, and a run opened under it would have
// that turn record as research, in a run it did not do. The request is refused and can be made again:
// the re-evaluation closes when its turn ends, and is read as closed after REEVALUATION_OPEN_MS.
export async function admitRun(domain: string, make: (kind: Run['kind']) => Run, staleMs: number): Promise<Admission> {
  // The change can be applied more than once (see updateAccount), so each attempt decides afresh.
  let admitted = false;
  let held: { reevaluation: string; until: string } | undefined;
  let fresh: Account | null = null;
  const account = await updateAccount(
    domain,
    (existing) => {
      // The record this attempt just made is already the new run.
      if (existing === fresh) return void (admitted = true);
      admitted = false;
      held = undefined;
      if (isOpen(existing.run) && Date.now() - Date.parse(existing.run.updatedAt) < staleMs) return false;
      const asked = existing.reevaluation;
      if (asked && reevaluating(existing)) {
        held = { reevaluation: asked.id, until: new Date(Date.parse(asked.startedAt) + REEVALUATION_OPEN_MS).toISOString() };
        return false;
      }
      if (isOpen(existing.run)) closeRun(existing, 'failed', { error: 'The run stopped reporting progress and was replaced.' });
      existing.run = { ...make('refresh'), status: 'running' };
      existing.stopReason = undefined;
      admitted = true;
    },
    () => (fresh = emptyAccount(domain, { ...make('first'), status: 'running' as const })),
  );
  return admitted ? { admitted, run: account.run } : { admitted, run: account.run, ...(held ? { held } : {}) };
}
// Settles the given run, or whichever run is open. A run that already closed, or was replaced, is left alone.
// A turn that ends late must not close a run it did not do: a session left on an earlier release can finish
// after a newer release has started the account's next run. So a turn names the run it belongs to, and
// when it cannot, the session it ran in. A run recorded against another session is left alone.
export async function settleRun(domain: string, status: Run['status'], details: { error?: string; summary?: string; runId?: string; sessionId?: string } = {}) {
  return updateAccount(domain, (account) => {
    if (!isOpen(account.run)) return false;
    if (details.runId ? details.runId !== account.run.id : Boolean(details.sessionId && account.run.sessionId && details.sessionId !== account.run.sessionId)) return false;
    closeRun(account, status, { error: details.error, summary: details.summary });
  });
}
// How many runs this server's store shows as started since a moment, across every account. The research
// route holds new runs to a daily number with it.
export async function runsStartedSince(sinceMs: number) {
  const since = new Date(sinceMs).toISOString();
  const accounts = await Promise.all((await listDomains()).slice(0, 500).map((domain) => readAccount(domain).catch(() => null)));
  let started = 0;
  for (const account of accounts) {
    if (!account) continue;
    const ids = new Set<string>();
    for (const run of [account.run, ...account.history]) if (run.startedAt >= since) ids.add(run.id);
    started += ids.size;
  }
  return started;
}
// Every provider call belongs to an open run. A message that arrives after its run closed spends nothing.
async function openAccount(domain: string) {
  const account = await readAccount(domain);
  if (!account || !isOpen(account.run))
    throw new Error(`No research run is open for ${domain}. A run starts from the account page’s Research or Refresh button, and this one has already finished.`);
  return account;
}
// Lets exactly one caller take the open run. A repeat of the same request finds it taken.
async function claimRun(domain: string) {
  let claimed = false;
  await updateAccount(domain, (account) => {
    claimed = false;
    if (!isOpen(account.run) || account.run.claimedAt) return false;
    account.run.claimedAt = now();
    claimed = true;
  }).catch(() => null);
  return claimed;
}
const inRun = (account: Account, at?: string) => Boolean(at && at >= account.run.startedAt);

// ---------------------------------------------------------------- Company identity
export async function resolveAccount(domain: string, signal?: AbortSignal) {
  const current = await openAccount(domain);
  // Already resolved in this run, such as when the same request is delivered twice. Reuse it.
  if (current.identity.status === 'resolved' && inRun(current, current.identity.checkedAt)) return { resolved: true, ...current.identity };
  const done = await startStep(domain, 'Resolve the company for ' + domain, 'Deepline company-to-info');
  try {
    const { output } = await runPlay('prebuilt/company-to-info', { domain }, ['company_found', 'company_name', 'company_domain'], { signal, maxCredits: 3 });
    const found = output.company_found !== false && Boolean(text(output.company_name));
    const returned = text(output.company_domain);
    // A company already resolved stays resolved when a later check finds no match. The facts on the page
    // came from a lookup that did match, and a miss now is recorded as this check's result, not as their erasure.
    if (!found && current.identity.status === 'resolved') return keepIdentity(domain, done, reason(output.miss_reason) ?? 'No company matched this domain.');
    const account = await updateAccount(domain, (a) => {
      // The description comes from its own lookup, so a fresh resolve keeps the one already read.
      const { description, summary, descriptionSource, describedAt } = a.identity;
      a.identity = found
        ? {
            status: 'resolved',
            source: 'Deepline company-to-info',
            checkedAt: now(),
            description,
            summary,
            descriptionSource,
            describedAt,
            name: text(output.company_name),
            linkedinUrl: text(output.company_linkedin_url),
            industry: text(output.industry),
            headcount: typeof output.headcount === 'number' ? output.headcount : undefined,
            hq: text(output.hq_location),
            hqCountry: text(output.hq_country),
            foundedYear: typeof output.founded_year === 'number' ? output.founded_year : undefined,
            totalFundingUsd: typeof output.total_funding_usd === 'number' ? output.total_funding_usd : undefined,
            fundingStage: text(output.latest_funding_stage),
            lastFundingDate: text(output.last_funding_date),
            detail: returned && !sameSite(returned, domain) ? `The provider lists ${returned} as this company’s domain.` : undefined,
          }
        : { status: 'unresolved', source: 'Deepline company-to-info', checkedAt: now(), detail: reason(output.miss_reason) ?? 'No company matched this domain.' };
    });
    await done(found ? 'done' : 'failed', found ? account.identity.name : account.identity.detail);
    if (found) return { resolved: found, ...(await describeCompany(domain, signal)) };
    return { resolved: found, ...account.identity };
  } catch (error) {
    rethrowAbort(error);
    const detail = failure(error);
    // The same holds when the check itself fails, as it does when the provider is out of credits.
    if (current.identity.status === 'resolved') return keepIdentity(domain, done, detail);
    await updateAccount(domain, (a) => {
      a.identity = { status: 'error', source: 'Deepline company-to-info', checkedAt: now(), detail };
    });
    await done('failed', detail);
    return { resolved: false, status: 'error' as const, detail };
  }
}
// Leaves a resolved company as it is after a recheck that did not confirm it. The step on Activity says what
// the recheck returned, and the identity notes that its facts are from the earlier lookup.
async function keepIdentity(domain: string, done: Awaited<ReturnType<typeof startStep>>, why: string) {
  const account = await updateAccount(domain, (a) => {
    if (a.identity.status !== 'resolved') return false;
    a.identity.detail = `The latest recheck did not confirm this company (${why.replace(/\.$/, '')}). The facts shown are from the lookup on ${(a.identity.checkedAt ?? a.createdAt).slice(0, 10)}.`;
  });
  await done('failed', why + ' The company facts already on the page were kept.');
  return { resolved: true, kept: true, ...account.identity };
}

// What the company does. The company lookup returns facts and no description, so this is read from
// PredictLeads' record for the domain, in the provider's own words. One lookup, kept for thirty days: a
// refresh inside that time reuses what is saved. A miss or a failure is recorded as the step's result and
// leaves the account without a description. Nothing is written in its place.
const DESCRIPTION_KEPT_MS = 30 * 24 * 60 * 60_000;
async function describeCompany(domain: string, signal?: AbortSignal) {
  const current = (await readAccount(domain))!;
  const identity = current.identity;
  if (identity.description && identity.describedAt && Date.now() - Date.parse(identity.describedAt) < DESCRIPTION_KEPT_MS) return identity;
  const source = 'PredictLeads company record';
  const done = await startStep(domain, 'Read what ' + (identity.name ?? domain) + ' does', source);
  try {
    const play = await playRef('company-profile.play.ts');
    const { output } = await runPlay(play, { company_domain: domain }, ['description', 'miss_reason'], { signal, timeoutSeconds: 60, maxCredits: 1 });
    const description = text(output.description);
    if (!description) {
      await done('skipped', reason(output.miss_reason) ?? 'No description returned.');
      return identity;
    }
    const account = await updateAccount(domain, (a) => {
      if (a.identity.status !== 'resolved') return false;
      Object.assign(a.identity, { description, summary: text(output.summary), descriptionSource: source, describedAt: now() });
    });
    await done('done', description.length > 120 ? description.slice(0, 117).trimEnd() + '…' : description);
    return account.identity;
  } catch (error) {
    rethrowAbort(error);
    // A server with no saved play named for this lookup says so. It is not a failed lookup.
    const unset = error instanceof ProviderError && ['not_configured', 'play_missing', 'cli_missing'].includes(error.code);
    await done(unset ? 'skipped' : 'failed', failure(error));
    return identity;
  }
}

// ---------------------------------------------------------------- People discovery
type Contact = Record<string, any>;
function keyFor(account: Account, contact: Contact) {
  const first = text(contact.first_name) ?? '',
    last = text(contact.last_name) ?? '';
  const sameName = Object.values(account.people).find((person) => nameKey(person.firstName, person.lastName) === nameKey(first, last));
  if (sameName) return sameName.key;
  const handle = text(contact.linkedin_url)?.match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1];
  return slug(decodeURIComponent(handle ?? '')) || nameKey(first, last);
}
const candidate = (person: Person) => ({
  key: person.key,
  name: person.name,
  title: person.title,
  location: person.location,
  confidence: person.confidence,
  needsReview: person.needsReview || undefined,
  roleEvidence: person.evidence.role.slice(0, 3),
  companyEvidence: person.evidence.company.slice(0, 2),
  published: Boolean(person.publishedAt),
});

export type PeopleQuery = { question: string; roles: string[]; seniority?: string[]; limit?: number };
export async function findPeople(domain: string, query: PeopleQuery, signal?: AbortSignal) {
  const before = await openAccount(domain);
  const sameRoles = (roles: string[]) => [...roles].sort().join('|').toLowerCase() === [...query.roles].sort().join('|').toLowerCase();
  const repeat = before.searches.find((search) => inRun(before, search.at) && !search.error && sameRoles(search.roles));
  if (repeat)
    return {
      found: repeat.found,
      newPeople: 0,
      note: 'This run already searched these roles. Returning the people it found instead of searching again.',
      people: Object.values(before.people).filter((person) => person.foundBy.includes(repeat.question)).map(candidate),
    };
  const limit = Math.min(10, Math.max(1, Math.round(query.limit ?? 5)));
  const done = await startStep(domain, query.question, 'Deepline company-to-contact');
  const input = {
    domain,
    roles: query.roles,
    limit,
    ...(before.identity.name ? { company_name: before.identity.name } : {}),
    ...(before.identity.linkedinUrl ? { linkedin_company_url: before.identity.linkedinUrl } : {}),
    ...(query.seniority?.length ? { seniority: query.seniority } : {}),
  };
  try {
    const { output } = await runPlay('prebuilt/company-to-contact', input, ['contacts', 'contact_found'], { signal, maxCredits: 2 });
    const contacts: Contact[] = (Array.isArray(output.contacts) ? output.contacts : []).filter((c: Contact) => text(c?.first_name) || text(c?.last_name));
    const keys: string[] = [];
    let added = 0;
    const account = await updateAccount(domain, (a) => {
      keys.length = added = 0;
      for (const contact of contacts) {
        const key = keyFor(a, contact);
        if (!key) continue;
        keys.push(key);
        const known = a.people[key];
        const evidence = { role: list(contact.role_match_evidence), company: list(contact.company_match_evidence), identity: list(contact.identity_evidence) };
        if (known) {
          // Found again through another question. Keep what is already known, including contact data.
          if (!known.foundBy.includes(query.question)) known.foundBy.push(query.question);
          for (const kind of ['role', 'company', 'identity'] as const) known.evidence[kind] = [...new Set([...known.evidence[kind], ...evidence[kind]])];
          known.title = text(contact.title) ?? known.title;
          known.linkedinUrl ??= text(contact.linkedin_url);
          known.observedAt = now();
          continue;
        }
        added++;
        const first = text(contact.first_name) ?? '',
          last = text(contact.last_name) ?? '';
        const email = text(contact.email);
        a.people[key] = {
          key,
          name: [first, last].filter(Boolean).join(' '),
          firstName: first,
          lastName: last,
          title: text(contact.title) ?? '',
          linkedinUrl: text(contact.linkedin_url),
          location: text(contact.location),
          source: 'Deepline company-to-contact' + (text(contact.source) ? ' · ' + text(contact.source) : ''),
          confidence: text(contact.confidence),
          needsReview: contact.needs_review === true,
          foundBy: [query.question],
          evidence,
          observedAt: now(),
          email: email
            ? { status: 'found', value: email, source: 'Deepline company-to-contact', validated: false, validation: 'Not validated', checkedAt: now() }
            : { status: 'pending' },
          phone: { status: 'pending' },
        };
      }
      linkOrgRows(a);
      a.searches.push({ at: now(), question: query.question, roles: query.roles, seniority: query.seniority, limit, found: keys.length, newPeople: added, missReason: keys.length ? undefined : reason(output.miss_reason) });
    });
    await done('done', keys.length ? `${keys.length} matched, ${added} new` : 'No current match' + (reason(output.miss_reason) ? ` (${reason(output.miss_reason)})` : ''));
    return { found: keys.length, newPeople: added, missReason: keys.length ? undefined : reason(output.miss_reason), people: keys.map((key) => candidate(account.people[key])) };
  } catch (error) {
    rethrowAbort(error);
    const detail = failure(error);
    await updateAccount(domain, (a) => {
      a.searches.push({ at: now(), question: query.question, roles: query.roles, seniority: query.seniority, limit, found: 0, newPeople: 0, error: detail });
    });
    await done('failed', detail);
    return { found: 0, newPeople: 0, error: detail, people: [] };
  }
}

// ---------------------------------------------------------------- People discovery by responsibility
// A second way to find people, for the agent to choose when a question is about what someone does and
// titles will not find them: a semantic search of professional profiles for a sentence about the work
// (lib/semantic-people.ts). It runs beside the role search and replaces none of it.
//
// What comes back is a ranking by fit, and a profile's employer is a name on the profile. Neither is
// taken for more than it is:
//
// - Fit supports no buying role. Nothing here sets one, and publishing applies the same rules as ever.
// - A profile makes no one a person on the account. Each is matched against what the account's own
//   lookups hold (placeLead): a person the role search returned, or a roster row that confirms employment.
//   Those can be published, by the key or the row id they already have, through publishPerson and its
//   checks. The rest are leads. A lead is saved on the search and never among the people, so it cannot be
//   published, and the result says what would confirm it: the role search or the roster.
// - It is not a role search, so it adds nothing to `foundBy`.
//
// Asking the same thing again in a run searches nothing: the profiles saved the first time are matched
// against the account as it stands now, which is how a lead that a later lookup confirmed is picked up.
// A run sends a set number of searches (semanticSearchAllowance), stops asking after two failures, and
// stops at once when the search is not available to this server. A semantic question is never answered
// by a search on titles or keywords.
export type SemanticPeopleQuery = { question: string; query: string; limit?: number };
const PROFILE_LINE = 'Their LinkedIn profile says of this position: ';
const SEMANTIC_NOTE =
  'These profiles were ranked by how well their text fits the search. That is why they were retrieved and no more: a fit supports no buying role, and a person found this way gets only the role their title supports. ' +
  '`people` are already on the account with their own evidence of employment: publish by `key`. `roster` are org chart rows that confirm the person works here: publish by `orgRowId`. ' +
  '`leads` are tied to the company only by a name on a profile and cannot be published. To confirm one, ask find_people for the title shown or read the org chart, then call this again with the same query: that call searches nothing and says where each profile now stands.';
const SEMANTIC_STOP = 'Semantic search is not available for the rest of this run. Do not call it again. Carry on with find_people, and do not give a title search as the answer to a semantic one: if the question still depends on it, record the gap.';
const SEMANTIC_RETRY = 'The search failed and returned nobody. It can be tried once more in this run. A title search does not answer it.';
// Where each returned profile stands against the account, as the agent reads it.
function semanticReadback(account: Account, leads: SemanticLead[]) {
  const people: (ReturnType<typeof candidate> & { rank: number; matchedBy: string; profileSays?: string })[] = [];
  const roster: { orgRowId: string; name: string; title: string; employment?: string; rank: number; matchedBy: string; profileSays?: string }[] = [];
  const unconfirmed: { name: string; statedTitle?: string; statedEmployer?: string; linkedinUrl?: string; rank: number; profileSays?: string; why: string }[] = [];
  const leftOut: { name: string; why: string }[] = [];
  for (const lead of leads) {
    const placed = placeLead(account, lead);
    const shown = { rank: lead.rank, ...(lead.profileSays ? { profileSays: lead.profileSays } : {}) };
    if (placed.at === 'person') {
      if (!people.some((entry) => entry.key === placed.key)) people.push({ ...candidate(account.people[placed.key]), ...shown, matchedBy: placed.by });
    } else if (placed.at === 'roster') {
      const row = account.orgChart.rows.find((entry) => entry.id === placed.rowId)!;
      roster.push({ orgRowId: row.id, name: row.name, title: row.title, employment: row.employment?.detail, ...shown, matchedBy: placed.by });
    } else if (placed.at === 'lead') unconfirmed.push({ name: lead.name, statedTitle: lead.stated?.title, statedEmployer: lead.stated?.company, linkedinUrl: lead.linkedinUrl, ...shown, why: placed.reason });
    else leftOut.push({ name: lead.name, why: placed.reason });
  }
  return { people, roster, leads: unconfirmed, leftOut };
}
// Keeps what a profile says about the position on the person it provably belongs to: the one with that
// same LinkedIn profile. A match on the name alone writes nothing. Returns the people matched either way.
function noteProfiles(account: Account, leads: SemanticLead[]) {
  const keys: string[] = [];
  for (const lead of leads) {
    const placed = placeLead(account, lead);
    if (placed.at !== 'person') continue;
    if (!keys.includes(placed.key)) keys.push(placed.key);
    const person = account.people[placed.key];
    if (placed.by === 'profile' && lead.profileSays) person.evidence.role = [...person.evidence.role.filter((line) => !line.startsWith(PROFILE_LINE)), `${PROFILE_LINE}“${lead.profileSays}”`];
  }
  return keys;
}
export async function findPeopleSemantic(domain: string, input: SemanticPeopleQuery, signal?: AbortSignal) {
  const before = await openAccount(domain);
  const query = semanticQuery(input.query);
  if (query.length < 12) throw new Error('Describe the work in a sentence: what the person owns or does. A job title belongs in find_people.');
  const answer = (account: Account, leads: SemanticLead[], note = SEMANTIC_NOTE) => {
    const placed = semanticReadback(account, leads);
    return { mode: 'semantic' as const, query, returned: leads.length, found: placed.people.length + placed.roster.length, ...placed, note };
  };
  const nothing = (error: string, note: string) => ({ mode: 'semantic' as const, query, returned: 0, found: 0, people: [], roster: [], leads: [], leftOut: [], error, note });

  const asked = before.searches.filter((search) => search.semantic && inRun(before, search.at));
  const same = asked.find((search) => !search.error && search.semantic!.query.toLowerCase() === query.toLowerCase());
  if (same) {
    // Asked already in this run. The profiles it returned are read again against the account as it is now.
    const leads = same.semantic!.leads ?? [];
    const account = await updateAccount(domain, (a) => {
      const saved = a.searches.find((search) => search.at === same.at && search.semantic);
      if (!saved?.semantic) return false;
      saved.semantic.keys = noteProfiles(a, leads);
      const placed = semanticReadback(a, leads);
      saved.found = placed.people.length + placed.roster.length;
      if (saved.found) saved.missReason = undefined;
    });
    return answer(account, leads, 'This run already ran this search, and nothing was searched again. The profiles it returned were read against the account as it stands now. ' + SEMANTIC_NOTE);
  }
  const closed = asked.find((search) => search.semantic!.unavailable);
  if (closed) return nothing(closed.error ?? 'Semantic search is not available to this server.', SEMANTIC_STOP);
  const failed = asked.filter((search) => search.error);
  if (failed.length >= 2) return nothing('Two semantic searches have failed in this run. The last: ' + failed.at(-1)!.error, SEMANTIC_STOP);
  // One search from the run's allowance, reserved before the provider is asked.
  const max = semanticSearchAllowance();
  let granted = false;
  await updateAccount(domain, (a) => {
    granted = false;
    if ((a.run.lookups.semanticSearches ?? 0) >= max) return false;
    a.run.lookups.semanticSearches = (a.run.lookups.semanticSearches ?? 0) + 1;
    granted = true;
  });
  if (!granted) return nothing(`This run allows ${max} semantic ${max === 1 ? 'search' : 'searches'} and has used ${max === 1 ? 'it' : 'them'}.`, SEMANTIC_STOP);

  const limit = Math.min(SEMANTIC_MAX_RESULTS, Math.max(1, Math.round(input.limit ?? 8)));
  const done = await startStep(domain, input.question, SEMANTIC_SOURCE);
  const result = await semanticLeads(query, { name: before.identity.name, domain, linkedinUrl: before.identity.linkedinUrl }, limit, signal);
  if (result.status !== 'ranked') {
    const unavailable = result.status === 'unavailable';
    await updateAccount(domain, (a) => {
      a.searches.push({ at: now(), question: input.question, roles: [], limit, found: 0, newPeople: 0, error: result.detail, semantic: { query, keys: [], ...(unavailable ? { unavailable: true } : {}) } });
    });
    await done(unavailable ? 'skipped' : 'failed', result.detail);
    return nothing(result.detail, unavailable ? SEMANTIC_STOP : SEMANTIC_RETRY);
  }
  const leads = result.leads.slice(0, limit);
  const account = await updateAccount(domain, (a) => {
    const keys = noteProfiles(a, leads);
    const placed = semanticReadback(a, leads);
    const found = placed.people.length + placed.roster.length;
    // No person is added here, so nobody is new: a profile is someone already on the account, or a lead.
    a.searches.push({ at: now(), question: input.question, roles: [], limit, found, newPeople: 0, missReason: found ? undefined : leads.length ? 'no profile returned is confirmed at the company' : 'no profile fit the search', semantic: { query, keys, leads } });
  });
  const out = answer(account, leads);
  await done('done', leads.length ? `${leads.length} ${leads.length === 1 ? 'profile' : 'profiles'} returned, ${out.found} confirmed at the company, ${out.leads.length} not confirmed` : 'No profile fit the search');
  return out;
}

// ---------------------------------------------------------------- Publishing
export type Publication = { key?: string; orgRowId?: string; role?: BuyingRole; relevance: string; team?: string };
export async function publishPerson(domain: string, entry: Publication) {
  const role = entry.role;
  if (role && needsEvidence.has(role.label) && role.basis !== 'evidence')
    throw new Error(`“${role.label}” needs a source that shows it. With only a title, use “Possible sponsor”, “Possible evaluator” or “Practitioner”.`);
  if (role?.basis === 'evidence' && role.rationale.trim().length < 20) throw new Error('An evidence-based role needs a rationale that names the source and what it says.');
  let key = entry.key ?? '';
  const account = await updateAccount(domain, (a) => {
    if (!a.people[key] && entry.orgRowId) {
      // A person known only from the org chart. The provider's record is the evidence of current employment.
      const row = a.orgChart.rows.find((r) => r.id === entry.orgRowId);
      if (!row) throw new Error('No org chart row has id ' + entry.orgRowId + '.');
      const listed = a.orgChart.provider === 'deepline';
      // A row of a people list is a match, and only one the index confirms on the staff can be published
      // on the list's word alone. An investor, an adviser or an unconfirmed match needs a lookup of their
      // own (find_people) to show they work here, and is then published by that lookup's key.
      // A list saved before contract positions were told apart can still mark one as current. The type decides.
      if (listed && (row.employment?.status !== 'current' || nonEmployee(row.employment.employmentType)))
        throw new Error(
          `“${row.name}” cannot be published from the people list alone. ` +
            (nonEmployee(row.employment?.employmentType)
              ? `The index gives their position at this company the employment type “${row.employment!.employmentType}”, which is a contract or freelance engagement and not a place on the staff.`
              : row.employment?.status === 'affiliated'
              ? 'The index shows a position at this company while their main position is elsewhere, which is an affiliation and not a place on the staff.'
              : 'The index matched them to this company and returned no position to confirm it.') +
            ' Publish them only if find_people returns them as a current employee, using the key it gives.',
        );
      key = row.personKey ?? nameKey(row.firstName, row.lastName);
      a.people[key] ??= {
        key,
        name: row.name,
        firstName: row.firstName,
        lastName: row.lastName,
        title: row.title,
        linkedinUrl: row.linkedinUrl,
        location: row.location,
        source: orgSource(a.orgChart.provider),
        foundBy: [],
        evidence: {
          role: [],
          company: [
            listed
              ? // What the index returned about the position, in its own terms: staff, another affiliation, or only a match.
                (row.employment?.detail ?? `Deepline’s people index matched this person to a current position at ${domain}. The saved list holds no position to confirm it.`)
              : `ZoomInfo lists this person at ${a.orgChart.company?.name ?? domain}` + (row.lastUpdated ? `, record updated ${row.lastUpdated.slice(0, 10)}` : '') + '.',
          ],
          identity: [],
        },
        observedAt: a.orgChart.checkedAt ?? now(),
        email: { status: 'pending' },
        phone: { status: 'pending' },
      };
      linkOrgRows(a);
    }
    const person = a.people[key];
    if (!person) throw new Error(`No lookup has returned a person with key “${key}”. Only people returned by find_people or the org chart can be published. A lead from find_people_semantic is not one until one of those returns them.`);
    // The tree's joins are worked out on the record as it stands at every publication, not only when this
    // one adds a person: a join saved earlier that the people now on the account no longer bear out is
    // withdrawn. Only the tree's positions are touched. No row and no person is changed by it.
    linkOrgTree(a);
    person.publishedAt ??= now();
    person.buyingRole = role ?? person.buyingRole ?? roleFromTitle(person.title);
    person.relevance = entry.relevance.trim() || person.relevance;
    person.team = text(entry.team) ?? person.team ?? person.org?.department;
  });
  const person = account.people[key];
  return { key, name: person.name, title: person.title, role: person.buyingRole!.label, email: person.email.status, phone: person.phone.status };
}

// ---------------------------------------------------------------- Contact details
type Field = 'email' | 'phone';
const settle = (domain: string, key: string, field: Field, value: ContactField) =>
  updateAccount(domain, (a) => {
    a.people[key][field] = { ...value, checkedAt: now() };
  });
// Reserves one lookup from the run's allowance, or reports that none is left.
// A field is looked up at most once in a run, however many times it is asked for.
const triedInRun = (account: Account, key: string, field: Field) => Boolean(account.run.tried?.includes(key + ':' + field));
async function reserve(domain: string, key: string, field: Field) {
  const max = contactAllowance(field);
  let granted = false;
  await updateAccount(domain, (a) => {
    granted = false;
    if (triedInRun(a, key, field)) return false;
    if (a.run.lookups[field] >= max) {
      // Said on the field itself, so the page shows why this one was left and that a refresh can take it up.
      if (a.people[key][field].status !== 'found')
        a.people[key][field] = { ...a.people[key][field], status: 'skipped', detail: `Not looked up. This run allows ${max} ${field} ${max === 1 ? 'lookup' : 'lookups'} and had used them.`, checkedAt: now() };
      return;
    }
    a.run.lookups[field]++;
    a.run.tried = [...(a.run.tried ?? []), key + ':' + field];
    granted = true;
  });
  return granted;
}
async function lookUpEmail(domain: string, person: Person, company: string | undefined, signal?: AbortSignal) {
  const unconfirmed = person.email.status === 'found' ? person.email : null;
  try {
    const input = { first_name: person.firstName, last_name: person.lastName, domain, ...(company ? { company_name: company } : {}), ...(person.linkedinUrl ? { linkedin_url: person.linkedinUrl } : {}) };
    const { output } = await runPlay('prebuilt/person-to-email', input, ['email', 'email_validated', 'miss_reason'], { signal, maxCredits: 3 });
    const email = text(output.email);
    if (email)
      return settle(domain, person.key, 'email', {
        status: 'found',
        value: email,
        source: 'Deepline person-to-email' + (text(output.email_source) ? ' · ' + text(output.email_source) : ''),
        validated: output.email_validated === true,
        validation: text(output.email_validation_status) ?? (output.email_validated === true ? 'valid' : 'Not validated'),
      });
    if (unconfirmed) return settle(domain, person.key, 'email', { ...unconfirmed, detail: 'The email finder could not confirm this address.' });
    return settle(domain, person.key, 'email', { status: 'missing', source: 'Deepline person-to-email', detail: reason(output.miss_reason) ?? 'No work email found.' });
  } catch (error) {
    rethrowAbort(error);
    if (unconfirmed) return settle(domain, person.key, 'email', { ...unconfirmed, detail: 'Validation failed: ' + failure(error) });
    return settle(domain, person.key, 'email', { status: 'error', source: 'Deepline person-to-email', detail: failure(error) });
  }
}
async function lookUpPhone(domain: string, person: Person, company: string | undefined, signal?: AbortSignal) {
  try {
    const input = {
      first_name: person.firstName,
      last_name: person.lastName,
      domain,
      ...(company ? { company_name: company } : {}),
      ...(person.linkedinUrl ? { linkedin_url: person.linkedinUrl } : {}),
      ...(person.email.status === 'found' && person.email.value ? { email: person.email.value } : {}),
    };
    const { output } = await runPlay('prebuilt/person-to-phone', input, ['phone', 'phone_source', 'phone_reject_reason', 'phone_validation_status'], { signal, maxCredits: 8 });
    const phone = text(output.phone);
    if (!phone) return settle(domain, person.key, 'phone', { status: 'missing', source: 'Deepline person-to-phone', detail: reason(output.phone_reject_reason) ?? 'No phone number found.' });
    return settle(domain, person.key, 'phone', {
      status: 'found',
      value: phone,
      source: 'Deepline person-to-phone' + (text(output.phone_source) ? ' · ' + text(output.phone_source) : ''),
      validated: output.phone_validated === true,
      validation: text(output.phone_validation_status),
      lineType: text(output.phone_line_type),
      // An active line is not proof that the number reaches this person.
      detail: output.phone_name_match === true ? 'Number matched to this person’s name.' : 'Ownership of the number is not verified.',
    });
  } catch (error) {
    rethrowAbort(error);
    return settle(domain, person.key, 'phone', { status: 'error', source: 'Deepline person-to-phone', detail: failure(error) });
  }
}
// A published person's contact card has three fields: a work email, a phone and a portrait. Each is its
// own lookup with its own allowance in a run, and each is made only when the caller names it. The card
// as a whole is what the scripted pass and the buying-group play ask for.
export type CardField = Field | 'photo';
export const CONTACT_CARD: CardField[] = ['email', 'phone', 'photo'];
// The fields settle independently. A value that is already found and validated is reused, not bought
// again, and so is the answer to a lookup this run has already made. Anything else that was asked for is
// looked up: a field never tried, and one an earlier run missed, failed on or left for lack of allowance,
// which is how a refresh retries it. A field that was not asked for is left exactly as it stands.
export async function enrichContact(domain: string, key: string, fields: CardField[] = CONTACT_CARD, signal?: AbortSignal) {
  return enrichCard(await openAccount(domain), key, fields, signal);
}
// The same for an account already read. Everything up to the first lookup happens without waiting on
// anything, so when a caller starts several people one after another from one read, their claims on the
// run's allowance are made in the order they were started. That is what lets a round of the group play
// give its allowance to the people ranked first (contactRounds).
async function enrichCard(account: Account, key: string, fields: CardField[], signal?: AbortSignal) {
  const domain = account.domain;
  const person = account.people[key];
  if (!person?.publishedAt) throw new Error(`Publish “${key}” before looking up contact details.`);
  const asked = new Set(fields);
  const wanted = (['email', 'phone'] as const).filter((field) => asked.has(field) && !(person[field].status === 'found' && (field === 'phone' || person[field].validated)) && !triedInRun(account, key, field));
  await Promise.all([
    // The portrait is a field of the card like the other two: read when it is asked for, and not otherwise.
    asked.has('photo') ? enrichPhoto(domain, person, signal) : undefined,
    ...wanted.map(async (field) => {
      if (!(await reserve(domain, key, field))) return;
      const done = await startStep(domain, `Look up ${field === 'email' ? 'work email' : 'phone'} for ${person.name}`, 'Deepline person-to-' + field);
      const after = await (field === 'email' ? lookUpEmail : lookUpPhone)(domain, person, account.identity.name, signal);
      const result = after.people[key][field];
      await done(result.status === 'error' ? 'failed' : 'done', result.status === 'found' ? 'Found' : result.detail);
    }),
  ]);
  const after = (await readAccount(domain))!.people[key];
  const view = (field: ContactField) => ({ status: field.status, value: field.value, validated: field.validated, detail: field.detail });
  return { key, email: view(after.email), phone: view(after.phone), photo: after.photo ? { status: after.photo.status, detail: after.photo.detail } : { status: 'skipped' as const, detail: 'No portrait lookup has been made for this person.' } };
}
// How the buying group's contact fields stand: each one found, not found by the provider, failed, or not
// looked up, with the people still short of a field.
export function contactOutcomes(account: Account) {
  const outcome = { found: 0, missing: 0, failed: 0, notLookedUp: 0 };
  const open: { key: string; field: Field; status: ContactField['status']; detail?: string }[] = [];
  for (const person of published(account))
    for (const field of ['email', 'phone'] as const) {
      const { status, detail } = person[field];
      if (status === 'found') outcome.found++;
      else {
        if (status === 'missing') outcome.missing++;
        else if (status === 'error') outcome.failed++;
        else outcome.notLookedUp++;
        open.push({ key: person.key, field, status, detail });
      }
    }
  return { people: published(account).length, fields: published(account).length * 2, ...outcome, open };
}
// What the open run has spent of each contact allowance, and what it has left.
export function contactAllowances(account: Account) {
  const of = (allowed: number, used = 0) => ({ allowed, used, left: Math.max(0, allowed - used) });
  return { email: of(contactAllowance('email'), account.run.lookups.email), phone: of(contactAllowance('phone'), account.run.lookups.phone), photo: of(portraitAllowance(), account.run.lookups.photo) };
}
// How the buying group's contact cards stand, as a caller reads it back: the email and phone outcomes
// above, the portraits beside them, the fields a lookup in this run could still settle, and the allowance
// left to do it with. Read from the record, so it costs nothing and can be asked for at any point.
export function contactReadback(account: Account, progress?: { done: number; of: number }) {
  const outcomes = contactOutcomes(account);
  const portraits = { found: 0, missing: 0, failed: 0, notLookedUp: 0 };
  for (const person of published(account)) {
    const status = person.photo?.status;
    if (status === 'found') portraits.found++;
    else if (status === 'missing') portraits.missing++;
    else if (status === 'error') portraits.failed++;
    else portraits.notLookedUp++;
  }
  // A field this run has already asked about is settled for the run. The rest of what is open can be asked for.
  const retryable = outcomes.open.filter((entry) => !triedInRun(account, entry.key, entry.field)).length;
  // Lookups this run started that have no answer saved: still out, or cut off when a step was interrupted.
  // A field is asked once in a run, so one that was cut off stays as it is until a refresh asks again.
  const unanswered = (account.run.tried ?? []).filter((entry) => {
    const at = entry.lastIndexOf(':');
    const field: ContactField | undefined = account.people[entry.slice(0, at)]?.[entry.slice(at + 1) as Field];
    return field !== undefined && !(field.checkedAt && field.checkedAt >= account.run.startedAt);
  }).length;
  return { ...outcomes, retryable, unanswered, portraits, allowance: contactAllowances(account), ...(progress ? { progress } : {}) };
}
// The contact cards of everyone published, in rounds of three people, as a play with no judgment in it:
// the agent calls it when it wants the group covered, and the scripted pass lists it as a step. Each
// round's lookups are saved as they settle, and the play hands back how the group stands after every
// round, so a caller sees the cards fill in and a play cut short has still said how far it got.
//
// People a rep would call first go first, in case an allowance runs out: the ones the caller names in
// `priority`, then the first contact an earlier pass recommended, then by buying role. A field found
// earlier, or already asked about in this run, is not bought again, so calling the play twice in a run
// costs nothing the second time, and calling it in a refresh retries what earlier runs did not find.
export type GroupLookup = { fields?: CardField[]; priority?: string[] };
export async function* contactRounds(domain: string, options: GroupLookup = {}, signal?: AbortSignal) {
  const account = await openAccount(domain);
  const fields = options.fields?.length ? options.fields : CONTACT_CARD;
  const named = options.priority ?? [];
  const order = (person: Person) => {
    const asked = named.indexOf(person.key);
    if (asked >= 0) return asked - named.length - 1;
    const at = contactOrder.indexOf(person.buyingRole?.label ?? '');
    return person.key === account.recommendation?.person ? -1 : at < 0 ? contactOrder.length : at;
  };
  const people = published(account).sort((a, b) => order(a) - order(b));
  yield contactReadback(account, { done: 0, of: people.length });
  for (let i = 0; i < people.length; i += 3) {
    // One read for the round, so the three people's claims on the allowance are made in rank order.
    // A run that closed in the meantime is found here, and the play stops instead of failing each person.
    const current = await openAccount(domain);
    await Promise.all(
      people.slice(i, i + 3).map((person) =>
        enrichCard(current, person.key, fields, signal).catch((error) => {
          rethrowAbort(error);
        }),
      ),
    );
    yield contactReadback((await readAccount(domain))!, { done: Math.min(i + 3, people.length), of: people.length });
  }
}
// The same play run to its end, for a caller that wants only where the group stands afterwards.
export async function completeContacts(domain: string, options: GroupLookup = {}, signal?: AbortSignal) {
  let last: ReturnType<typeof contactReadback> | undefined;
  for await (const round of contactRounds(domain, options, signal)) last = round;
  return last!;
}

// ---------------------------------------------------------------- Org chart
// Attaches each org chart row to the looked-up person it is, in both directions. A row and a person are
// the same when their LinkedIn profiles are, or, failing a profile on either side, when the name belongs to
// one row and one person. Two rows that share a name are two people, so neither is joined on the name: the
// row with the person's own profile is theirs, and the other is left alone.
const profileOf = (url?: string) => url?.match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1]?.toLowerCase();
function linkOrgRows(account: Account) {
  const people = Object.values(account.people);
  const named = (name: string) => people.filter((person) => nameKey(person.firstName, person.lastName) === name);
  const sharing = new Map<string, number>();
  for (const row of account.orgChart.rows) sharing.set(nameKey(row.firstName, row.lastName), (sharing.get(nameKey(row.firstName, row.lastName)) ?? 0) + 1);
  for (const row of account.orgChart.rows) {
    const name = nameKey(row.firstName, row.lastName);
    const candidates = named(name);
    const profile = profileOf(row.linkedinUrl);
    const byProfile = profile ? candidates.find((entry) => profileOf(entry.linkedinUrl) === profile) : undefined;
    // On the name alone: one row, one person, and no two profiles that disagree.
    const byName = sharing.get(name) === 1 && candidates.length === 1 && !(profile && profileOf(candidates[0].linkedinUrl) && profileOf(candidates[0].linkedinUrl) !== profile) ? candidates[0] : undefined;
    const person = byProfile ?? byName;
    if (!person) {
      // A join made before two rows were known to share the name is undone.
      if (row.personKey && candidates.some((entry) => entry.key === row.personKey) && sharing.get(name)! > 1) row.personKey = undefined;
      continue;
    }
    row.personKey = person.key;
    // Only ZoomInfo places a person in a department and tier. A row from a people list places no one.
    if (account.orgChart.provider !== 'deepline')
      person.org = { department: row.department || undefined, jobFunction: row.jobFunction, tier: row.tier, subTier: row.subTier, lastUpdated: row.lastUpdated, source: 'ZoomInfo org chart' };
    else if (!person.linkedinUrl && row.linkedinUrl) person.linkedinUrl = row.linkedinUrl;
  }
  // The reporting tree is joined to the same people and rows, after them, since it reads their joins.
  linkOrgTree(account);
}
// Where this server reads the people of a company from.
//   zoominfo  departments and tiers, through the sign-in ZoomInfo's CLI saved on a local machine
//   deepline  the people Deepline's index lists at the domain: names and titles, no placement
//   off       nothing is read
// ORG_CHART_SOURCE chooses. Unset, a local workspace uses ZoomInfo and a deployed server uses Deepline:
// the ZoomInfo sign-in belongs to a person at a machine and is never copied to a server.
export function orgChartSource(env: NodeJS.ProcessEnv = process.env): OrgProvider | 'off' {
  const wanted = env.ORG_CHART_SOURCE?.trim().toLowerCase();
  if (wanted === 'off' || wanted === 'deepline') return wanted;
  if (wanted === 'zoominfo') return deployed(env) ? 'deepline' : 'zoominfo';
  if (deployed(env)) return 'deepline';
  return env.ZOOMINFO_ORG_CHART === 'off' ? 'off' : 'zoominfo';
}
const orgSource = (provider?: OrgProvider) => (provider === 'deepline' ? 'Deepline people index' : 'ZoomInfo org chart');
const providerOf = (chart: Account['orgChart']): OrgProvider => chart.provider ?? 'zoominfo';
// Reads the people of the company: the roster, saved in `orgChart`. It reads nothing else. The reporting
// tree comes from another provider and has its own read (readReportingTree), and the photo pass over the
// rows has its own launch (enrichRosterPhotos). `reportingLines` only says whether a tree is saved, from
// the record, so the caller knows where that stands without a call being made for it.
//
// One thing can ride along, and only when the caller asks with `copyPhotos`: a people list arrives with a
// photo link for most rows, and the links are not kept. Copying them is free and has to happen with this
// read. Left uncopied, those rows are looked up by name later, by the photo pass, at provider cost.
export type RosterOptions = { department?: string; copyPhotos?: boolean };
export async function loadOrgChart(domain: string, options: RosterOptions = {}, signal?: AbortSignal) {
  const summary = await loadRoster(domain, options, signal);
  return { ...summary, reportingLines: treeNote((await readAccount(domain))?.orgTree) };
}
async function loadRoster(domain: string, options: RosterOptions = {}, signal?: AbortSignal) {
  const current = await openAccount(domain);
  const read = current.orgChart;
  const source = orgChartSource();
  // The whole chart, or this department, was already read in this run.
  if (inRun(current, read.checkedAt) && read.status !== 'pending' && (!options.department || read.filter?.split(/,\s*/).includes(options.department) || (read.status === 'available' && !read.filter && !read.truncated) || providerOf(read) === 'deepline'))
    return orgSummary(current);
  // A chart ZoomInfo placed people in is worth more than a list of names. A server that can only read the
  // list keeps the chart it was given and says so, instead of replacing departments and tiers with less.
  if (source !== 'zoominfo' && read.status === 'available' && read.rows.length && providerOf(read) === 'zoominfo') {
    const done = await startStep(domain, 'Keep the saved org chart', 'ZoomInfo org chart');
    const kept = `Kept as read from ZoomInfo${read.checkedAt ? ' on ' + read.checkedAt.slice(0, 10) : ''}. This server has no ZoomInfo credential, so the chart was not read again.`;
    const account = await updateAccount(domain, (a) => {
      a.orgChart.detail = kept;
      linkOrgRows(a);
    });
    await done('skipped', kept);
    return orgSummary(account);
  }
  if (source === 'off') {
    const detail = 'Reading the people of a company is turned off for this server.';
    const account = await updateAccount(domain, (a) => {
      if (a.orgChart.status === 'not_run' || a.orgChart.status === 'pending') a.orgChart = { ...a.orgChart, status: 'unavailable', source: 'Org chart', detail, checkedAt: now() };
    });
    return orgSummary(account);
  }
  const label = orgSource(source);
  const done = await startStep(domain, source === 'deepline' ? 'List the people at ' + (current.identity.name ?? domain) : 'Read department and tier data' + (options.department ? ' for ' + options.department : ''), label);
  await updateAccount(domain, (a) => {
    if (a.orgChart.status === 'not_run') a.orgChart.status = 'pending';
  });
  const result: PeopleResult = source === 'deepline' ? await companyPeople(domain, { companyName: current.identity.name, signal }) : await orgChart(domain, { department: options.department, signal });
  const account = await updateAccount(domain, (a) => {
    const kept = { reportingLines: a.orgChart.reportingLines, source: label, provider: source, checkedAt: now() };
    if (result.status !== 'available') {
      // A failed refresh keeps rows from an earlier successful read.
      a.orgChart = a.orgChart.rows.length ? { ...a.orgChart, detail: 'Latest refresh failed: ' + result.detail } : { ...kept, status: result.status, detail: result.detail, rows: [] };
      return;
    }
    // Rows from the other provider are a different kind of record and are not merged with these.
    const before = a.orgChart.status === 'available' && providerOf(a.orgChart) === source ? a.orgChart : undefined;
    const saved = new Map((before?.rows ?? []).map((row) => [row.id, row]));
    // A row read again keeps the portrait and profile already settled for it.
    const fresh = result.rows.map((row) => ({ ...row, photo: saved.get(row.id)?.photo, linkedinUrl: row.linkedinUrl ?? saved.get(row.id)?.linkedinUrl }));
    const common = { ...kept, photos: before ? a.orgChart.photos : undefined, status: 'available' as const, company: result.company };
    if (!result.filter && (!result.truncated || source === 'deepline')) {
      // The whole company came back, complete. The chart is exactly this read: every department, and
      // nobody ZoomInfo no longer lists. A people list is also taken as read: it is what the index returned now.
      a.orgChart = { ...common, rows: fresh, totalReported: result.totalReported, filter: undefined, truncated: result.truncated, fetched: result.fetched };
    } else {
      const rows = new Map(saved);
      for (const row of fresh) rows.set(row.id, row);
      // A partial read adds to what is saved. If the saved chart already holds the whole company, it stays
      // described as the whole company, with its own totals.
      const whole = before && !before.filter && !before.truncated && before.rows.length > 0;
      const filters = [...new Set([before?.filter, result.filter].filter(Boolean))];
      a.orgChart = whole
        ? { ...common, rows: [...rows.values()], totalReported: before.totalReported, filter: undefined, truncated: false, fetched: before.fetched }
        : { ...common, rows: [...rows.values()], totalReported: result.totalReported, filter: filters.join(', ') || undefined, truncated: result.truncated, fetched: result.fetched };
    }
    linkOrgRows(a);
  });
  if (result.status !== 'available') await done(result.status === 'error' ? 'failed' : 'skipped', result.detail);
  else if (source === 'deepline') await done('done', `${result.rows.length} people listed` + (result.truncated ? ', the index may hold more' : ''));
  else await done('done', `${result.rows.length} people in ${new Set(result.rows.map((row) => row.department)).size} departments`);
  // A people list arrives with its photos. When the caller asked for them, they are copied now, within a
  // time limit a server can afford, and whatever is left is the photo pass's to finish. When it did not,
  // nothing is copied and the summary says what was passed up.
  const offered = result.status === 'available' ? (result.photoLinks?.size ?? 0) : 0;
  let listedPhotos: { offered: number; copied: number; note: string } | undefined;
  if (result.status === 'available' && offered && options.copyPhotos) {
    const copying = await startStep(domain, 'Copy profile photos for the people listed', label);
    const { saved } = await saveListedPhotos(domain, result.photoLinks!, { deadlineAt: Date.now() + 60_000, signal }).catch((error) => {
      rethrowAbort(error);
      return { saved: 0 };
    });
    await copying('done', `${saved} of ${result.rows.length} copied`);
    listedPhotos = { offered, copied: saved, note: 'Copied from the links the list arrived with. Rows without a photo are left for the photo pass over the org chart.' };
  } else if (offered)
    listedPhotos = { offered, copied: 0, note: 'The list arrived with profile photos and they were not copied, because this read did not ask for them. The links are not kept. The photo pass over the org chart can still find these photos by name, at provider cost.' };
  const summary = orgSummary((await readAccount(domain))!);
  return listedPhotos ? { ...summary, listedPhotos } : summary;
}
// Photos for everyone on the chart, the most senior first. The pass works through every row in batches
// of 25 and saves each batch, so research is not held up and the page fills in as it goes. No contact
// details are looked up for these rows.
//   ORG_PHOTO_BATCHES_PER_RUN  cap the batches one run starts (unset: all rows; 0: none)
//   ORG_PHOTO_GAP_LOOKUPS      follow-up lookups one run starts for rows the index did not settle (default 200)
// Both are held per run: a pass launched in a run counts what it starts on that run (lib/photos.ts), and
// a second launch in the same run is given only what the first left.
export function orgPhotoBudget(env: NodeJS.ProcessEnv = process.env) {
  const cap = env.ORG_PHOTO_BATCHES_PER_RUN;
  const number = (name: string, fallback: number) => {
    const value = Number(env[name]);
    return Number.isInteger(value) && value >= 0 ? value : fallback;
  };
  return { maxBatches: cap === undefined || cap === '' ? undefined : number('ORG_PHOTO_BATCHES_PER_RUN', 0), gapLookups: number('ORG_PHOTO_GAP_LOOKUPS', 200) };
}
// `durable` means a workflow of its own finishes the pass (lib/photo-pass.ts), in slices that each end
// inside a function's lifetime. `in-process` means the server that launched it keeps it running.
export const photoPassMode = (env: NodeJS.ProcessEnv = process.env): 'durable' | 'in-process' => (env.ORG_PHOTO_PASS === 'durable' || (deployed(env) && env.ORG_PHOTO_PASS !== 'in-process') ? 'durable' : 'in-process');
// Where the photo pass over the roster stands and what this run may still spend on it, read from the record.
//   pass   not_started · running · paused (rows waiting, or it stopped on an error) · done · stopped (marked
//          as running, and silent for longer than a live pass can be)
export function rosterPhotoReadback(account: Account) {
  const budget = orgPhotoBudget();
  const used = account.run.lookups;
  const batchesLeft = budget.maxBatches === undefined ? undefined : Math.max(0, budget.maxBatches - (used.orgPhotoBatches ?? 0));
  const followUpsLeft = Math.max(0, budget.gapLookups - (used.orgPhotoGaps ?? 0));
  const state = account.orgChart.photos;
  return {
    ...orgPhotoCounts(account),
    // Rows the index did not settle that one follow-up lookup each could, within what the run has left.
    followUps: orgPhotoWork(account, followUpsLeft).gaps,
    pass: !state ? ('not_started' as const) : state.status === 'running' && !orgPhotoPassAlive(account) ? ('stopped' as const) : state.status,
    ...(state?.error ? { error: state.error } : {}),
    allowance: { batchesLeft: batchesLeft ?? ('all rows' as const), followUpsLeft },
  };
}
// How a server whose passes are durable starts one. It is handed in by the caller, because the module
// that starts workflow runs may not be imported from here: the workflow itself imports this file
// (lib/photo-pass-start.ts has both sides).
export type DurablePhotoStart = (domain: string, grant: { maxBatches: number | null; gapLookups: number; runId: string }) => Promise<{ started: boolean; reason?: string; runId?: string }>;
// Launches the photo pass over the roster for the open run, or says why there is nothing to launch. The
// caller chose to: nothing else starts a pass. It returns at once with where the rows stand. The pass
// carries on by itself, saves each batch as it settles, and outlives the call and the run. Calling again
// reads how far it has got, and joins a pass at work instead of starting a second one.
export async function enrichRosterPhotos(domain: string, options: { durable?: DurablePhotoStart } = {}) {
  const opened = await openAccount(domain);
  let account = opened;
  const answer = (launched: boolean, note: string, latest: Account = account) => ({ launched, note, ...rosterPhotoReadback(latest) });
  if (account.orgChart.status !== 'available' || !account.orgChart.rows.length) return answer(false, 'No org chart is saved for this account, so there are no rows to find photos for. Read the org chart first.');
  const budget = orgPhotoBudget();
  if (budget.maxBatches === 0) return answer(false, 'The photo pass over the org chart is turned off on this server (ORG_PHOTO_BATCHES_PER_RUN is 0).');
  // What the record already holds is put on the rows first, at no cost: a row for a published person
  // takes that person's portrait, and so needs no lookup of its own.
  await reconcileRowPortraits(domain);
  account = (await readAccount(domain)) ?? opened;
  const state = rosterPhotoReadback(account);
  if (state.pass === 'running') return answer(false, 'A photo pass is already at work on this org chart. Rows are saved as they settle. Call again to read how far it has got.');
  const batchesLeft = state.allowance.batchesLeft === 'all rows' ? undefined : state.allowance.batchesLeft;
  const rows = batchesLeft === 0 ? 0 : state.waiting;
  if (!rows && !state.followUps)
    return answer(false, state.waiting ? `This run’s allowance of ${budget.maxBatches} photo ${budget.maxBatches === 1 ? 'batch' : 'batches'} is used. ${state.waiting} ${state.waiting === 1 ? 'row is' : 'rows are'} left for a refresh.` : 'Every row on the org chart has been looked up. Nothing is left for a photo pass to do.');
  const grant = { maxBatches: batchesLeft ?? null, gapLookups: state.allowance.followUpsLeft, runId: account.run.id };
  const going = `It carries on after this call returns and after the run ends, 25 names to a batch, and each batch is saved as it settles. Call again to read how far it has got.`;
  if (photoPassMode() === 'durable') {
    // A deployed function cannot leave work behind it: whatever it leaves is frozen when the request ends.
    if (!options.durable) return answer(false, 'On this server a durable worker finishes the photo pass, and this caller cannot start one.');
    try {
      const started = await options.durable(domain, grant);
      return answer(started.started, started.started ? 'A durable photo pass has started. ' + going : `No pass was started: ${started.reason ?? 'the worker declined'}.`, (await readAccount(domain))!);
    } catch (error) {
      rethrowAbort(error);
      // Said on the account, where the page and the next caller read it, and never a failure of the run.
      const detail = 'The photo pass could not start: ' + String((error as Error)?.message ?? error).slice(0, 200);
      const after = await updateAccount(domain, (a) => {
        if (a.orgChart.status !== 'available') return false;
        a.orgChart.photos = { status: 'paused', updatedAt: now(), error: detail };
      });
      return answer(false, detail, after);
    }
  }
  void startOrgPhotoPass(domain, { maxBatches: batchesLeft, gapLookups: grant.gapLookups, runId: grant.runId });
  return answer(true, 'The photo pass has started. ' + going);
}
// What a model needs from the chart to choose its next lookup.
function orgSummary(account: Account) {
  const chart = account.orgChart;
  if (chart.status !== 'available') return { status: chart.status, detail: chart.detail };
  const departments: Record<string, number> = {};
  for (const row of chart.rows) departments[row.department || 'Unassigned'] = (departments[row.department || 'Unassigned'] ?? 0) + 1;
  // A people list places nobody in a department. What the index does state for a position is its
  // function, so the people it confirms on the staff are counted by that. It is the nearest a list comes
  // to the shape of the team: how many of the people read are in engineering, and what else is there.
  // It counts the rows read, which for a large company is the first part of the list.
  const functions: Record<string, number> = {};
  if (chart.provider === 'deepline')
    for (const row of chart.rows) {
      if (row.employment?.status !== 'current' || nonEmployee(row.employment.employmentType)) continue;
      const name = row.employment.function ?? 'Not stated';
      functions[name] = (functions[name] ?? 0) + 1;
    }
  return {
    status: 'available' as const,
    provider: orgSource(chart.provider),
    company: chart.company,
    note:
      chart.provider === 'deepline'
        ? 'This is a list of profiles Deepline’s index matches to a current position at the domain, in no order. A match is not an employee: each row says in `employment` whether the index confirms the person on the staff (current), holding another affiliation such as investor, board member or adviser (affiliated), or only matched (unconfirmed). Publish someone who is not current only with other evidence that they work there. A row gives no department, no tier and no reporting line, and none may be inferred. For a large company it is the first part of the list, not the whole company.'
        : 'Tiers rank people inside a department (1 is highest). They are not reporting lines, and no reporting line can be recorded from them.',
    totalReported: chart.totalReported,
    filter: chart.filter,
    truncated: chart.truncated,
    departments,
    ...(chart.provider === 'deepline' ? { functions } : {}),
    // The most senior rows of each department, enough to choose who to look at next.
    rows: [...chart.rows]
      .sort((a, b) => (a.tier || 99) - (b.tier || 99) || (a.subTier || 99) - (b.subTier || 99))
      .slice(0, 60)
      .map((row) => ({ id: row.id, name: row.name, title: row.title, department: row.department, tier: row.tier, subTier: row.subTier, personKey: row.personKey, ...(row.employment ? { employment: row.employment.status, function: row.employment.function, seniority: row.employment.seniority, employmentDetail: row.employment.detail } : {}) })),
  };
}

// ---------------------------------------------------------------- Reporting tree
// Who reports to whom, as The Org states it (lib/theorg.ts). The tree is the provider's own positions and
// manager ids, saved whole with where and when they were read. No line is ever added to it: not from a
// tier, a title or the order of a list, and not by a model, which has no tool that writes one.
//
// The tree adds nobody to the account. Its positions are not candidates for the buying group and cannot
// be published: only a person a lookup returned can be (publishPerson). What the tree gains from the rest
// of the record is a join, so a position can show the portrait and open the profile of the person it is.

// Joins each position to the looked-up person and the roster row it is. The Org gives a name and a title
// and no profile to compare, so the test is narrow on purpose: the whole name, of two words or more, held
// by exactly one position on the tree, and by no more than one person and one row of the account. A name
// two positions share, or two people, is joined to nobody. So is a name whose person and row were found
// to be different profiles. A person the tree names differently (a middle name, a short form) is left
// unjoined: the page shows the position and the person apart, which is true, where a guess might not be.
// Every join is worked out afresh each time, so one that stops being certain is withdrawn.
const wholeName = (name?: string) => (name ?? '').trim().split(/\s+/).filter(Boolean);
export function linkOrgTree(account: Account) {
  const tree = account.orgTree;
  if (!tree?.nodes.length) return;
  const byName = <T>(items: T[], key: (item: T) => string) => {
    const found = new Map<string, T[]>();
    for (const item of items) found.set(key(item), [...(found.get(key(item)) ?? []), item]);
    return found;
  };
  const positions = byName(tree.nodes, (node) => slug(node.name ?? ''));
  const people = byName(Object.values(account.people), (person) => nameKey(person.firstName, person.lastName));
  const rows = byName(account.orgChart.rows, (row) => nameKey(row.firstName, row.lastName));
  for (const node of tree.nodes) {
    delete node.personKey;
    delete node.rowId;
    const name = slug(node.name ?? '');
    if (wholeName(node.name).length < 2 || positions.get(name)!.length !== 1) continue;
    const named = people.get(name) ?? [];
    const listed = rows.get(name) ?? [];
    if (named.length > 1 || listed.length > 1) continue;
    const [person] = named;
    const [row] = listed;
    // A person and a row with one name that were not joined to each other are two profiles. The position
    // could be either, so it is neither.
    if (person && row && row.personKey !== person.key) continue;
    if (person) node.personKey = person.key;
    if (row) node.rowId = row.id;
  }
}

// Where a tree came from: read by this server, or seeded from a saved response of the same request.
export type TreeOrigin = { origin: 'api' } | { origin: 'file'; file: string; readAt: string };
// Writes the outcome of one read into the account. A read that returned positions is the tree, exactly:
// every position of this read and none of an earlier one. A read that returned none keeps a tree already
// saved, with the date it was read, and says what the latest attempt came to. Only `orgTree` is touched.
export function saveOrgTree(account: Account, result: OrgTreeResult, from: TreeOrigin = { origin: 'api' }) {
  const at = now();
  const saved = account.orgTree;
  if (result.status !== 'available') {
    if (saved?.status === 'available' && saved.nodes.length > 0) {
      account.orgTree = { ...saved, triedAt: at, attempts: result.attempts, detail: `${result.code === 'not_configured' ? 'Not read again' : 'The latest read did not replace it'}: ${result.detail} The tree shown was read on ${(saved.checkedAt ?? at).slice(0, 10)}.` };
      // The kept tree is joined to the people and rows the account holds now.
      linkOrgTree(account);
    } else account.orgTree = { status: result.status, provider: 'theorg', source: THE_ORG_SOURCE, endpoint: result.endpoint, checkedAt: at, triedAt: at, attempts: result.attempts, detail: result.detail, nodes: [] };
    return;
  }
  account.orgTree = {
    status: 'available',
    provider: 'theorg',
    source: THE_ORG_SOURCE,
    endpoint: result.endpoint,
    origin: from.origin,
    ...(from.origin === 'file' ? { file: from.file, checkedAt: from.readAt, seededAt: at, detail: `Seeded from a saved response of The Org’s org-chart request (${from.file}). No call was made to read it.` } : { checkedAt: at, attempts: result.attempts }),
    triedAt: at,
    fetched: result.fetched,
    // Copies, so joining them to this account's people leaves the read itself as it was returned.
    nodes: result.nodes.map((node) => ({ ...node })),
  };
  linkOrgTree(account);
}

// What a model is told about the tree: that it exists and is not its to extend. The lines themselves are
// on the account page and are not handed over as people to publish.
const NO_TREE_NOTE = 'No reporting tree is saved for this account. Reading one is its own lookup (read_reporting_tree). Until one is saved, no reporting line may be stated or inferred.';
type TreeNote = { status: OrgTree['status']; source: string; positions?: number; readAt?: string; detail?: string; note: string };
const treeNote = (tree?: OrgTree): TreeNote =>
  tree?.status === 'available'
    ? {
        status: 'available',
        source: tree.source,
        positions: tree.nodes.length,
        readAt: tree.checkedAt,
        detail: tree.detail,
        note: 'The Org’s reporting tree for this company is saved and drawn on the account page exactly as The Org states it. It is not a list of candidates: publish a person only as find_people or the org chart rows return them. You cannot add, change or infer a reporting line.',
      }
    : { status: tree?.status ?? 'not_run', source: THE_ORG_SOURCE, detail: tree?.detail, note: NO_TREE_NOTE };

// Reads the tree once in a run and saves it, when a caller asks for it: the reporting-tree tool or the
// scripted pass. Nothing else reads it, so a run in which nobody asked keeps the tree it had, or none.
// A refresh that asks reads it again, which is also how a read that failed or found no chart is retried.
// The read itself retries a slow or failing answer (lib/theorg.ts). A server with no key for The Org
// says so as the step's result and keeps any tree already saved.
//
// One run makes one request for the tree, whoever asks and from wherever:
//   in one process   callers acting for the same run share one read (treeReads).
//   across servers   the read is claimed on the run in the account record before The Org is asked, in a
//                    write the store admits one of. A server that finds the read claimed asks nothing and
//                    waits for what the claimant saves, which is then the run's answer for it too.
//   afterwards       whatever the read came to, positions or a failure, is saved as this run's attempt,
//                    and asking again in the run returns it. A failed read is retried by a refresh.
// A read is the run's that began it: a run started while an earlier run's read is still out makes its own,
// and is never handed the earlier one's. A caller that joined a read whose first caller was then stopped
// reads for itself.
//
// A claim does not outlive its reader. A reader that is stopped gives its claim up at once. One that died
// leaves it, and past `staleMs` it is taken over: that is longer than a read can last with every retry,
// pause and timeout it has (lib/theorg.ts), so a reader still at work is never taken for one that died.
// Taking over is the one case where a run may ask The Org twice, and the earlier request got no answer.
export const treeClaim = { staleMs: theOrgRetry.attempts * theOrgRetry.timeoutMs + (theOrgRetry.attempts - 1) * 5_000 + 15_000, pollMs: 1_000 };
// Where a run's read of the tree stands on the record, for the reader named.
//   closed    the run is not the account's open run any more. Nothing is read for it.
//   settled   the read was made in this run and its outcome is saved.
//   mine      this reader holds the claim.
//   taken     another reader holds it, and not for longer than a read can last.
//   free      nobody holds it, or whoever did left it behind.
function treeReadState(account: Account, runId: string, reader: string) {
  if (account.run.id !== runId || !isOpen(account.run)) return 'closed';
  const tree = account.orgTree;
  // Strictly after the run began: closing a run stamps a read it left pending with the moment it closed,
  // which is the same moment the run replacing it begins, and that stamp is the earlier run's attempt.
  if (tree && tree.status !== 'pending' && tree.triedAt && tree.triedAt > account.run.startedAt) return 'settled';
  const claim = account.run.treeRead;
  if (claim?.by === reader) return 'mine';
  return claim && Date.now() - Date.parse(claim.at) < treeClaim.staleMs ? 'taken' : 'free';
}
const treeReads = new Map<string, Promise<TreeNote>>();
export async function loadOrgTree(domain: string, signal?: AbortSignal): Promise<TreeNote> {
  const current = await openAccount(domain);
  const key = domain + ' ' + current.run.id;
  const going = treeReads.get(key);
  if (going)
    return going.catch((error) => {
      if (['AbortError', 'TimeoutError'].includes((error as Error)?.name) && !signal?.aborted) return loadOrgTree(domain, signal);
      throw error;
    });
  const read = readOrgTree(domain, current, signal).finally(() => treeReads.delete(key));
  treeReads.set(key, read);
  return read;
}
// Why a read that has just come back is not written, when it is not. Reads can overlap: a turn left over
// from a run that was replaced, or a second server instance working the same run. The one that lands last
// must not undo a later one's work, so it is checked against the record as it is at the moment of the write.
//   another run   the account has moved on to a run after the one this read was for, open or finished.
//                 The tree is that run's to read, and whatever it saved stays.
//   a later tree  positions were read or seeded after this read began. They are at least as recent as
//                 these, so they stay. A failed attempt recorded in that time is no such thing, and a
//                 read that did return positions replaces it.
function supersededRead(account: Account, runId: string, began: string) {
  if (account.run.id !== runId) return 'A later research run started for this account before this read came back. The tree is that run’s to read, and what it saved was kept.';
  const held = account.orgTree;
  if (held?.status === 'available' && held.nodes.length > 0 && (held.seededAt ?? held.checkedAt ?? '') > began) return 'Another read of this tree finished while this one was out. Its positions were kept.';
  return undefined;
}
async function readOrgTree(domain: string, current: Account, signal?: AbortSignal): Promise<TreeNote> {
  const runId = current.run.id;
  const reader = randomUUID();
  let began = '';
  // Take the read, or learn that it is made or being made. Nothing is asked of The Org before the claim
  // is on the record, and the wait ends by itself: the claimant saves, gives up, or its claim goes stale.
  for (;;) {
    const account = await updateAccount(domain, (a) => {
      // The change can be applied more than once (see updateAccount), and each time it decides afresh on
      // the record as it then is. Of two servers writing at once, the second finds the first one's claim.
      if (treeReadState(a, runId, reader) !== 'free') return false;
      a.run.treeRead = { by: reader, at: now() };
      // The page says the tree is being read only where there is none to show yet, and only when a call follows.
      if (theOrgStatus().ready && (!a.orgTree || a.orgTree.status === 'not_run')) a.orgTree = { status: 'pending', provider: 'theorg', source: THE_ORG_SOURCE, endpoint: orgTreeEndpoint(domain), nodes: [] };
    });
    const state = treeReadState(account, runId, reader);
    if (state === 'mine') {
      began = account.run.treeRead!.at;
      break;
    }
    // Made already in this run, by this server or another, or the run is over: what the record holds.
    if (state === 'closed' || state === 'settled') return treeNote(account.orgTree);
    await sleep(treeClaim.pollMs, undefined, { signal });
  }
  let done: Awaited<ReturnType<typeof startStep>>;
  let result: OrgTreeResult;
  try {
    done = await startStep(domain, 'Read reporting lines for ' + (current.identity.name ?? domain), THE_ORG_SOURCE);
    result = await fetchOrgTree(domain, { signal });
  } catch (error) {
    // Stopped with no answer. The claim is given up now, so the run's next caller reads without waiting
    // for it to go stale.
    await updateAccount(domain, (a) => {
      if (treeReadState(a, runId, reader) !== 'mine') return false;
      delete a.run.treeRead;
    }).catch(() => undefined);
    throw error;
  }
  let superseded: string | undefined;
  const account = await updateAccount(domain, (a) => {
    // Decided afresh on each attempt, as above.
    superseded = supersededRead(a, runId, began);
    if (superseded) return false;
    // The outcome is on the record as this run's attempt from here, and the claim has done its work.
    delete a.run.treeRead;
    saveOrgTree(a, result);
  });
  if (superseded) {
    // Nothing of this read is on the record. The caller is told what the record holds.
    await done('skipped', superseded);
    return treeNote(account.orgTree);
  }
  const tree = account.orgTree!;
  if (result.status === 'available') {
    // How many positions are joined to people on the account is left to the page: the roster is read at
    // the same moment, so a count taken here would depend on which of the two finished first.
    const lines = result.fetched.kept - result.fetched.tops - result.fetched.unlinked;
    await done('done', `${result.fetched.kept} ${result.fetched.kept === 1 ? 'position' : 'positions'}, ${lines} reporting ${lines === 1 ? 'line' : 'lines'}`);
  } else await done(result.status === 'error' ? 'failed' : 'skipped', result.detail + (tree.status === 'available' ? ' The tree already on the page was kept.' : ''));
  return treeNote(tree);
}
// The read behind the reporting-tree tool: The Org's tree for the open run, or what the record holds when
// there is nothing to ask. A failure of the read is the answer, said in the same shape, and never an
// error for the caller to handle: the tree already saved, if any, is still the account's.
export async function readReportingTree(domain: string, signal?: AbortSignal): Promise<TreeNote> {
  const account = await openAccount(domain);
  // A domain that did not resolve to a company has no chart to ask for.
  if (account.identity.status !== 'resolved') return { ...treeNote(account.orgTree), detail: account.orgTree?.detail ?? 'The domain has not resolved to a company, so The Org was not asked.' };
  return loadOrgTree(domain, signal).catch((error): TreeNote => {
    rethrowAbort(error);
    return { status: 'error', source: THE_ORG_SOURCE, detail: failure(error), note: NO_TREE_NOTE };
  });
}

// Puts a tree into a saved account without a research run: from a saved response of The Org's request, or
// from a read the caller just made (scripts/org-tree.mjs). It changes `orgTree` and nothing else on the
// record: no person, row, contact detail or run is added, removed or rewritten, and the store stamps
// the record's update time as it does for any write. It never creates an account. Without `write` it
// returns what the record would hold and saves nothing.
//
// It stands aside when research is open for the account, when the read holds no positions, and when the
// record already holds a tree read later than this one, unless `force` says to replace it.
export type TreeSeed = { result: OrgTreeResult; from: TreeOrigin; write?: boolean; force?: boolean };
export async function seedOrgTree(domain: string, seed: TreeSeed): Promise<{ written: boolean; reason?: string; account: Account | null }> {
  const account = await readAccount(domain);
  if (!account) return { written: false, reason: `No saved account for ${domain}. A tree is added to an account research has already made, never to a new one.`, account: null };
  const readAt = seed.from.origin === 'file' ? seed.from.readAt : now();
  const refusal = (a: Account) => {
    if (isOpen(a.run)) return `Research is open for ${domain}. Let it finish, then seed the tree.`;
    if (seed.result.status !== 'available') return seed.result.detail;
    const held = a.orgTree;
    if (!seed.force && held?.status === 'available' && held.checkedAt && held.checkedAt > readAt)
      return `The account already holds a tree read on ${held.checkedAt.slice(0, 10)}, later than this one (${readAt.slice(0, 10)}). Use --force to replace it.`;
    return undefined;
  };
  const preview = structuredClone(account);
  const reason = refusal(preview);
  if (reason) return { written: false, reason, account };
  saveOrgTree(preview, seed.result, seed.from);
  if (!seed.write) return { written: false, account: preview };
  // Decided again under the account's lock, on the record as it is at the moment of the write.
  // Set afresh each time the change is applied, as any change that reports to its caller must be.
  const decided: { refused?: string } = {};
  const after = await updateAccount(domain, (a) => {
    decided.refused = refusal(a);
    if (decided.refused) return false;
    saveOrgTree(a, seed.result, seed.from);
  });
  return decided.refused ? { written: false, reason: decided.refused, account: after } : { written: true, account: after };
}

// ---------------------------------------------------------------- Outcome
export async function recordGap(domain: string, question: string, reason: string) {
  await updateAccount(domain, (a) => {
    a.gaps = a.gaps.filter((gap) => gap.question !== question);
    a.gaps.push({ at: now(), question, reason });
  });
  return { recorded: true };
}
export type Outcome = { recommendation?: { person: string; rationale: string }; coverage: Coverage[]; stopReason: string };
// Records the outcome of a pass and looks nothing up. It hands back how the buying group's contact fields
// stand, from the record, so the caller can see what the pass is leaving behind and decide whether to ask
// for it. Fields nobody looked up are shown on the page as not looked up, which is what they are.
export async function finishPass(domain: string, outcome: Outcome, basis: 'agent' | 'scripted') {
  const account = await updateAccount(domain, (a) => {
    const known = (key: string) => Boolean(a.people[key]?.publishedAt);
    if (outcome.recommendation) {
      if (!known(outcome.recommendation.person)) throw new Error(`“${outcome.recommendation.person}” is not a published person.`);
      a.recommendation = { ...outcome.recommendation, basis, at: now() };
    }
    a.coverage = outcome.coverage.map((entry) => ({ ...entry, people: entry.people.filter(known) }));
    a.stopReason = outcome.stopReason;
  });
  const contacts = contactReadback(account);
  return {
    recorded: true,
    contacts: { people: contacts.people, fields: contacts.fields, found: contacts.found, notFound: contacts.missing, failed: contacts.failed, notLookedUp: contacts.notLookedUp, retryable: contacts.retryable },
    ...(isOpen(account.run) && contacts.retryable
      ? { note: `Recording the outcome looked nothing up. ${contacts.retryable} email or phone ${contacts.retryable === 1 ? 'field has' : 'fields have'} not been asked for in this run and can still be looked up (enrich_buying_group). Left as they are, they show on the page as not looked up.` }
      : {}),
  };
}

// ---------------------------------------------------------------- Readback
// Where the account stands, read from the record: no provider is asked and nothing is spent. It is how a
// caller sees what a pass has done so far, and how a refresh, or a run picking up after one that stopped,
// learns what is left before it chooses what to ask for. `outstanding` lists what an enrichment step
// could still do in the open run. It is a list of options, not of obligations, and nothing acts on it.
export async function reviewAccount(domain: string) {
  const account = await readAccount(domain);
  if (!account) return { saved: false as const, note: `No account is saved for ${domain}. A record is made when research starts from the account page.` };
  const run = account.run;
  const open = isOpen(run);
  const since = (at?: string) => Boolean(at && at > run.startedAt);
  // Who the record says to start with: the person of a recommendation recorded with its comparison while
  // a rep may be shown it, and otherwise the first contact the buying-group pass named (firstContact in
  // lib/signals.ts). The page and the Slack card read the same.
  const first = firstContact(account)?.person;
  // What each published person wrote that the record holds as their own words, for linking beside a
  // recommendation for that person (ownPosts in lib/signals.ts). Absent when it holds none.
  const ownPosts = ownPostsReadback(account);
  const order = (person: Person) => {
    const at = contactOrder.indexOf(person.buyingRole?.label ?? '');
    return person.key === first ? -1 : at < 0 ? contactOrder.length : at;
  };
  const group = published(account).sort((a, b) => order(a) - order(b));
  const contacts = contactReadback(account);
  const chart = account.orgChart;
  const photos = rosterPhotoReadback(account);
  const tree = account.orgTree;
  const resolved = account.identity.status === 'resolved';
  const portraitsLeft = group.filter((person) => person.photo?.status !== 'found' && !since(person.photo?.checkedAt)).length;

  const outstanding: string[] = [];
  if (!resolved) outstanding.push('The company is not resolved, so nothing else can be looked up for it yet.');
  else {
    if (!since(chart.checkedAt)) outstanding.push(chart.status === 'available' ? `The org chart was last read on ${(chart.checkedAt ?? '').slice(0, 10)} and has not been read in this run.` : 'The org chart has not been read.');
    if (!since(tree?.triedAt)) outstanding.push(tree?.status === 'available' ? `The reporting tree shown was read on ${(tree.checkedAt ?? '').slice(0, 10)} and has not been read again in this run.` : 'No reporting tree has been asked for in this run.');
    if (contacts.retryable) outstanding.push(`${contacts.retryable} email or phone ${contacts.retryable === 1 ? 'field' : 'fields'} of the buying group can still be looked up in this run (${contacts.allowance.email.left} email and ${contacts.allowance.phone.left} phone lookups left).`);
    if (contacts.unanswered) outstanding.push(`${contacts.unanswered} contact ${contacts.unanswered === 1 ? 'lookup' : 'lookups'} started in this run ${contacts.unanswered === 1 ? 'has' : 'have'} no answer saved: still out, or cut off. A field is asked once in a run, so a refresh is what retries one that was cut off.`);
    if (portraitsLeft) outstanding.push(`${portraitsLeft} of the buying group ${portraitsLeft === 1 ? 'has' : 'have'} no portrait and none has been looked up in this run (${contacts.allowance.photo.left} portrait lookups left).`);
    if (chart.status === 'available' && photos.pass !== 'running' && (photos.waiting || photos.followUps))
      outstanding.push(`${photos.waiting} org chart ${photos.waiting === 1 ? 'row is' : 'rows are'} waiting for a photo lookup and ${photos.followUps} could take a follow-up, and no photo pass is at work` + (photos.error ? ` (the last one stopped: ${photos.error})` : '') + '.');
  }
  return {
    saved: true as const,
    run: { kind: run.kind, status: run.status, open, mode: run.mode, startedAt: run.startedAt, ...(run.error ? { error: run.error } : {}) },
    // What the company lookups returned that bears on who to look for: how big it is, what it does and how old it is.
    company: {
      status: account.identity.status,
      name: account.identity.name,
      industry: account.identity.industry,
      headcount: account.identity.headcount,
      does: account.identity.summary ?? account.identity.description,
      foundedYear: account.identity.foundedYear,
      fundingStage: account.identity.fundingStage,
      hq: account.identity.hq,
      detail: account.identity.detail,
    },
    buyingGroup: group.map((person) => ({
      key: person.key,
      name: person.name,
      title: person.title,
      role: person.buyingRole?.label,
      basis: person.buyingRole?.basis,
      rationale: person.buyingRole?.rationale,
      firstContact: person.key === first || undefined,
      email: person.email.status,
      phone: person.phone.status,
      photo: person.photo?.status ?? ('skipped' as const),
    })),
    // People a lookup returned who are not published. They are not on the page.
    candidates: Object.values(account.people).filter((person) => !person.publishedAt).length,
    contacts: { people: contacts.people, fields: contacts.fields, found: contacts.found, notFound: contacts.missing, failed: contacts.failed, notLookedUp: contacts.notLookedUp, retryable: contacts.retryable, unanswered: contacts.unanswered, open: contacts.open.slice(0, 24), portraits: contacts.portraits, allowance: contacts.allowance },
    orgChart:
      chart.status === 'available'
        ? { status: chart.status, provider: orgSource(chart.provider), rows: chart.rows.length, readInThisRun: since(chart.checkedAt), readAt: chart.checkedAt, filter: chart.filter, truncated: chart.truncated, detail: chart.detail, photos }
        : { status: chart.status, detail: chart.detail },
    reportingTree: { ...treeNote(tree), askedInThisRun: since(tree?.triedAt) },
    searches: account.searches.filter((search) => since(search.at)).map((search) => ({
      question: search.question,
      found: search.found,
      newPeople: search.newPeople,
      ...(search.error ? { error: search.error } : {}),
      // A search of profiles by responsibility: the sentence searched, and how many profiles it returned in all.
      ...(search.semantic ? { semantic: search.semantic.query, profilesReturned: search.semantic.leads?.length ?? 0 } : {}),
    })),
    // What public sources show, the strongest current finding first, and the agentic tools by team.
    signals: signalsReadback(account),
    // Whether each published person has been reached on X in this run: asked about for a handle, put
    // through the separate professional profile lookup, and their posts read. Each is its own status
    // (lib/x-coverage.ts). The two specialists work at the same moment, so a person published late can
    // be missed by the one that reads public posts. This is where that shows.
    ...(open ? { buyingGroupOnX: groupOnX(account) } : {}),
    // Who the account agent last recommended writing to, and whether that was in this run. A saved reason
    // to write now is handed on only while it still rests on current evidence, and is said to be withheld
    // when it does not. One written from a finding the research has since retired is withheld whole, with
    // the findings named, for the primary recommendation and for one kept beside it alike.
    outreach: account.outreach ? { ...standingOutreach(account)!, recordedInThisRun: account.outreach.runId === run.id } : undefined,
    // The ones kept beside it, each for somebody else: an entry for the person the first is now for is
    // passed over, and is never listed as the first a second time (standingOptions in lib/signals.ts).
    additionalOutreach: standingOptions(account).filter((entry) => entry.message || entry.retiredFindings),
    // Which finding leads and who is first, as the page and the Slack card show them today, with the
    // findings a rep can raise today and what the record shows of each. It is what recommend_outreach's
    // `lead` is chosen from, and what the saved decision is read back by.
    ranking: rankingReadback(account),
    ...(ownPosts ? { ownPosts } : {}),
    outcome: { recommendation: account.recommendation, coverage: account.coverage, gaps: account.gaps.map((gap) => ({ question: gap.question, reason: gap.reason })), stopReason: account.stopReason },
    outstanding: open ? outstanding : [],
    ...(open
      ? {}
      : reevaluating(account)
        ? { note: 'No research run is open for this account, and none is needed: a re-evaluation of the saved record is. Nothing can be looked up. recommend_outreach records the recommendation again from what this answer holds. Once it has, recommend_outreach_options records the others kept beside it, or none: `additionalOutreach` here lists what an earlier turn kept, beside the first as it was then.' }
        : { note: 'No research run is open for this account, so nothing more can be looked up until one is started from the account page.' }),
  };
}

// ---------------------------------------------------------------- Scripted pass
// The fixed sequence used when no reasoning model is configured. It applies no judgment: every role
// comes from a title rule and is labelled that way on the page.
//
// It is a play, and every step of it is written here. The enrichment steps are the same operations the
// agent's tools call, asked for by name: the roster with the photos it arrives with, the photo pass over
// its rows, the reporting tree, and the whole contact card for everyone published. Nothing runs because
// something else did, and nothing is left for the end of the turn to pick up.
export async function runScriptedPass(domain: string, signal?: AbortSignal, steps: { durable?: DurablePhotoStart } = {}) {
  if (!(await claimRun(domain))) return { resolved: false, people: 0, skipped: 'This run is already in progress or has finished. Nothing was looked up again.' };
  const identity = await resolveAccount(domain, signal);
  if (!identity.resolved) {
    await recordGap(domain, 'Which company is this?', identity.detail ?? 'The domain did not resolve to a company.');
    return { resolved: false, people: 0 };
  }
  // The roster, then the photo pass over it, which carries on beside the rest and after the run. A pass
  // that cannot start is recorded on the account and never stops the research.
  const roster = async () => {
    await loadOrgChart(domain, { copyPhotos: true }, signal);
    await enrichRosterPhotos(domain, steps).catch((error) => {
      rethrowAbort(error);
    });
  };
  await Promise.all([roster(), readReportingTree(domain, signal), ...baselineSearches.map((search) => findPeople(domain, search, signal))]);
  let account = (await readAccount(domain))!;
  const candidates = Object.values(account.people)
    .filter((person) => !person.publishedAt && person.foundBy.length)
    .map((person) => ({ person, role: roleFromTitle(person.title) }))
    .filter(({ role }) => role.label !== 'Contact')
    .slice(0, 12);
  // Context for the rep, from what the lookups returned and nothing more: the title, and the question
  // the person was found by. The role evidence stays on the profile, where it is shown as evidence.
  for (const { person, role } of candidates)
    await publishPerson(domain, { key: person.key, role, relevance: scriptedContext({ title: person.title, question: person.foundBy[0] }, account.identity.name) });
  account = (await readAccount(domain))!;
  const ranked = published(account).sort((a, b) => contactOrder.indexOf(a.buyingRole!.label) - contactOrder.indexOf(b.buyingRole!.label));
  const first = ranked.find((person) => !person.needsReview) ?? ranked[0];
  // The whole contact card for everyone published: work email, phone and portrait, three people at a
  // time, the first contact leading and the rest in the order a rep would call them.
  await completeContacts(domain, { fields: CONTACT_CARD, priority: first ? [first.key] : [] }, signal);

  const withRole = (label: string) => ranked.filter((person) => person.buyingRole!.label === label).map((person) => person.key);
  const coverage = (role: string, label: string, question: string): Coverage =>
    withRole(label).length
      ? { role, status: 'searched', people: withRole(label), note: 'Title match only. No source shows this person in the role.' }
      : { role, status: 'searched', people: [], note: `“${question}” returned no current match.` };
  const searches = account.searches.filter((search) => search.at >= account.run.startedAt);
  const failed = searches.filter((search) => search.error).length;
  await finishPass(
    domain,
    {
      recommendation: first && {
        person: first.key,
        rationale: `Possible starting point, chosen by a fixed rule that prefers developer-tooling titles, then engineering leadership. ${first.buyingRole!.rationale} What is missing: a named project or initiative that connects ${first.firstName} to a need for Devin.`,
      },
      coverage: [
        { role: 'Owner of the work', status: 'waiting', people: [], note: 'Needs engineering research to name a project first. That research is not part of this pass.' },
        coverage('Evaluator', 'Possible evaluator', baselineSearches[1].question),
        coverage('Sponsor', 'Possible sponsor', baselineSearches[0].question),
        { role: 'Approver', status: 'waiting', people: [], note: 'No source names who approves engineering tooling spend.' },
      ],
      stopReason:
        'The scripted pass ran its three fixed role searches and stopped. It does not follow up on what it finds.' + (failed ? ` ${failed} of ${searches.length} searches failed and can be retried with a refresh.` : ''),
    },
    'scripted',
  );
  return { resolved: true, people: ranked.length };
}

// Portrait lookups live in photos.ts. Scripts and tests reach them through here.
export { enrichOrgPhotos, finishOrgPhotoPass, lookUpPhoto, orgPhotoCounts, orgPhotoWork, orgPhotosSettled, saveConfirmedPhoto, saveListedPhotos, sameName, sameProfile, choosePhoto, safePhotoUrl } from './photos.ts';
