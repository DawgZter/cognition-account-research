// The research operations. Agent tools and the scripted pass both call these, so every path records
// the same evidence in the same way. Each operation writes to the account as soon as its lookup settles.
import { deployed, ProviderError, runPlay } from './deepline.ts';
import { enrichPhoto, saveListedPhotos, startOrgPhotoPass } from './photos.ts';
import { companyPeople, type PeopleResult } from './people.ts';
import { sameSite } from './domain.ts';
import { baselineSearches, contactOrder, needsEvidence, roleFromTitle } from './roles.ts';
import { emptyAccount, listDomains, now, readAccount, startStep, updateAccount, type Account, type BuyingRole, type ContactField, type Coverage, type OrgProvider, type Person, type Run } from './store.ts';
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
const allowance = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
};
const published = (account: Account) => Object.values(account.people).filter((person) => person.publishedAt);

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
  account.history.unshift({ id: run.id, kind: run.kind, status: run.status, mode: run.mode, model: run.model, startedAt: run.startedAt, finishedAt: run.finishedAt, error: run.error });
  account.history = account.history.slice(0, 20);
}
export type Admission = { admitted: true; run: Run } | { admitted: false; run: Run };
// Decides whether a new run may start and starts it, in one step under the account's lock. Two requests
// for the same domain cannot both be admitted: the second sees the first one's open run and joins it.
// An open run that has written nothing for staleMs is treated as stopped and replaced.
export async function admitRun(domain: string, make: (kind: Run['kind']) => Run, staleMs: number): Promise<Admission> {
  // The change can be applied more than once (see updateAccount), so each attempt decides afresh.
  let admitted = false;
  let fresh: Account | null = null;
  const account = await updateAccount(
    domain,
    (existing) => {
      // The record this attempt just made is already the new run.
      if (existing === fresh) return void (admitted = true);
      admitted = false;
      if (isOpen(existing.run)) {
        if (Date.now() - Date.parse(existing.run.updatedAt) < staleMs) return false;
        closeRun(existing, 'failed', { error: 'The run stopped reporting progress and was replaced.' });
      }
      existing.run = { ...make('refresh'), status: 'running' };
      existing.stopReason = undefined;
      admitted = true;
    },
    () => (fresh = emptyAccount(domain, { ...make('first'), status: 'running' as const })),
  );
  return { admitted, run: account.run };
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
    const account = await updateAccount(domain, (a) => {
      a.identity = found
        ? {
            status: 'resolved',
            source: 'Deepline company-to-info',
            checkedAt: now(),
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
    return { resolved: found, ...account.identity };
  } catch (error) {
    rethrowAbort(error);
    const detail = failure(error);
    await updateAccount(domain, (a) => {
      a.identity = { status: 'error', source: 'Deepline company-to-info', checkedAt: now(), detail };
    });
    await done('failed', detail);
    return { resolved: false, status: 'error' as const, detail };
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
      key = row.personKey ?? nameKey(row.firstName, row.lastName);
      const listed = a.orgChart.provider === 'deepline';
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
              ? `Deepline’s people index lists this person with a current employer at ${domain}.`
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
    if (!person) throw new Error(`No lookup has returned a person with key “${key}”. Only people returned by find_people or the org chart can be published.`);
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
async function reserve(domain: string, key: string, field: Field) {
  const max = field === 'email' ? allowance('RESEARCH_MAX_EMAIL_LOOKUPS', 10) : allowance('RESEARCH_MAX_PHONE_LOOKUPS', 4);
  let granted = false;
  await updateAccount(domain, (a) => {
    granted = false;
    if (a.run.lookups[field] >= max) {
      if (a.people[key][field].status === 'pending')
        a.people[key][field] = { status: 'skipped', detail: `Not looked up. This run allows ${max} ${field} ${max === 1 ? 'lookup' : 'lookups'}.`, checkedAt: now() };
      return;
    }
    a.run.lookups[field]++;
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
// Email and phone settle independently. A value that is already found and validated is reused, not bought again.
export async function enrichContact(domain: string, key: string, fields: Field[], signal?: AbortSignal) {
  const account = await openAccount(domain);
  const person = account.people[key];
  if (!person?.publishedAt) throw new Error(`Publish “${key}” before looking up contact details.`);
  const wanted = [...new Set(fields)].filter((field) => !(person[field].status === 'found' && (field === 'phone' || person[field].validated)));
  await Promise.all([
    // The portrait is part of enriching a person, so it is read here without being asked for.
    enrichPhoto(domain, person, signal),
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
  return { key, email: view(after.email), phone: view(after.phone), photo: after.photo?.status ?? 'skipped' };
}

// ---------------------------------------------------------------- Org chart
// Attaches each org chart row to the looked-up person with the same name, in both directions.
function linkOrgRows(account: Account) {
  const byName = new Map(Object.values(account.people).map((person) => [nameKey(person.firstName, person.lastName), person]));
  for (const row of account.orgChart.rows) {
    const person = byName.get(nameKey(row.firstName, row.lastName));
    if (!person) continue;
    row.personKey = person.key;
    // Only ZoomInfo places a person in a department and tier. A row from a people list places no one.
    if (account.orgChart.provider !== 'deepline')
      person.org = { department: row.department || undefined, jobFunction: row.jobFunction, tier: row.tier, subTier: row.subTier, lastUpdated: row.lastUpdated, source: 'ZoomInfo org chart' };
    else if (!person.linkedinUrl && row.linkedinUrl) person.linkedinUrl = row.linkedinUrl;
  }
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
export async function loadOrgChart(domain: string, options: { department?: string } = {}, signal?: AbortSignal) {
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
    orgPhotoPass(domain);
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
  if (result.status === 'available') {
    // A people list arrives with its photos. They are copied now, within a time limit a server can afford,
    // and whatever is left is the photo pass's to finish.
    if (result.photoLinks?.size) {
      const copying = await startStep(domain, 'Copy profile photos for the people listed', label);
      const { saved } = await saveListedPhotos(domain, result.photoLinks, { deadlineAt: Date.now() + 60_000, signal }).catch((error) => {
        rethrowAbort(error);
        return { saved: 0 };
      });
      await copying('done', `${saved} of ${result.rows.length} copied`);
    }
    orgPhotoPass(domain);
  }
  return orgSummary((await readAccount(domain))!);
}
// Photos for everyone on the chart, the most senior first. The pass works through every row in batches
// of 25 and saves each batch, so research is not held up and the page fills in as it goes. No contact
// details are looked up for these rows.
//   ORG_PHOTO_BATCHES_PER_RUN  cap the batches one run starts (unset: all rows; 0: none)
//   ORG_PHOTO_GAP_LOOKUPS      follow-up lookups for rows the index did not settle (default 200)
//
// A process that stays up (a local server, a script) starts the pass here and leaves it running. A deployed
// function cannot: work it leaves behind is frozen when the request ends. There the research channel starts
// a durable pass of its own (agent/lib/photo-pass.ts) when the run settles, and this does nothing.
export function orgPhotoBudget(env: NodeJS.ProcessEnv = process.env) {
  const cap = env.ORG_PHOTO_BATCHES_PER_RUN;
  const number = (name: string, fallback: number) => {
    const value = Number(env[name]);
    return Number.isInteger(value) && value >= 0 ? value : fallback;
  };
  return { maxBatches: cap === undefined || cap === '' ? undefined : number('ORG_PHOTO_BATCHES_PER_RUN', 0), gapLookups: number('ORG_PHOTO_GAP_LOOKUPS', 200) };
}
// `durable` means something outside this process finishes the pass, so nothing is started here.
export const photoPassMode = (env: NodeJS.ProcessEnv = process.env): 'durable' | 'in-process' => (env.ORG_PHOTO_PASS === 'durable' || (deployed(env) && env.ORG_PHOTO_PASS !== 'in-process') ? 'durable' : 'in-process');
function orgPhotoPass(domain: string) {
  if (photoPassMode() === 'durable') return;
  const { maxBatches, gapLookups } = orgPhotoBudget();
  if (maxBatches === 0) return;
  void startOrgPhotoPass(domain, { maxBatches, gapLookups });
}
// What a model needs from the chart to choose its next lookup.
function orgSummary(account: Account) {
  const chart = account.orgChart;
  if (chart.status !== 'available') return { status: chart.status, detail: chart.detail };
  const departments: Record<string, number> = {};
  for (const row of chart.rows) departments[row.department || 'Unassigned'] = (departments[row.department || 'Unassigned'] ?? 0) + 1;
  return {
    status: 'available' as const,
    provider: orgSource(chart.provider),
    company: chart.company,
    note:
      chart.provider === 'deepline'
        ? 'This is a list of people Deepline’s index shows as currently employed at the domain, in no order. It gives a name and a title only: no department, no tier and no reporting line, and none may be inferred. For a large company it is the first part of the list, not the whole company.'
        : 'Tiers rank people inside a department (1 is highest). They are not reporting lines, and no reporting line can be recorded from them.',
    totalReported: chart.totalReported,
    filter: chart.filter,
    truncated: chart.truncated,
    departments,
    // The most senior rows of each department, enough to choose who to look at next.
    rows: [...chart.rows]
      .sort((a, b) => (a.tier || 99) - (b.tier || 99) || (a.subTier || 99) - (b.subTier || 99))
      .slice(0, 60)
      .map((row) => ({ id: row.id, name: row.name, title: row.title, department: row.department, tier: row.tier, subTier: row.subTier, personKey: row.personKey })),
  };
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
export async function finishPass(domain: string, outcome: Outcome, basis: 'agent' | 'scripted') {
  await updateAccount(domain, (a) => {
    const known = (key: string) => Boolean(a.people[key]?.publishedAt);
    if (outcome.recommendation) {
      if (!known(outcome.recommendation.person)) throw new Error(`“${outcome.recommendation.person}” is not a published person.`);
      a.recommendation = { ...outcome.recommendation, basis, at: now() };
    }
    a.coverage = outcome.coverage.map((entry) => ({ ...entry, people: entry.people.filter(known) }));
    a.stopReason = outcome.stopReason;
  });
  return { recorded: true };
}

// ---------------------------------------------------------------- Scripted pass
// The fixed sequence used when no reasoning model is configured. It applies no judgment: every role
// comes from a title rule and is labelled that way on the page.
export async function runScriptedPass(domain: string, signal?: AbortSignal) {
  if (!(await claimRun(domain))) return { resolved: false, people: 0, skipped: 'This run is already in progress or has finished. Nothing was looked up again.' };
  const identity = await resolveAccount(domain, signal);
  if (!identity.resolved) {
    await recordGap(domain, 'Which company is this?', identity.detail ?? 'The domain did not resolve to a company.');
    return { resolved: false, people: 0 };
  }
  await Promise.all([loadOrgChart(domain, {}, signal), ...baselineSearches.map((search) => findPeople(domain, search, signal))]);
  let account = (await readAccount(domain))!;
  const candidates = Object.values(account.people)
    .filter((person) => !person.publishedAt && person.foundBy.length)
    .map((person) => ({ person, role: roleFromTitle(person.title) }))
    .filter(({ role }) => role.label !== 'Contact')
    .slice(0, 12);
  for (const { person, role } of candidates)
    await publishPerson(domain, { key: person.key, role, relevance: `Returned for “${person.foundBy[0]}”` + (person.evidence.role[0] ? ' · ' + person.evidence.role[0] : '') });
  account = (await readAccount(domain))!;
  const ranked = published(account).sort((a, b) => contactOrder.indexOf(a.buyingRole!.label) - contactOrder.indexOf(b.buyingRole!.label));
  // Email for everyone the allowance covers. Phone for the first few, since it costs the most.
  const phones = allowance('RESEARCH_MAX_PHONE_LOOKUPS', 4);
  for (let i = 0; i < ranked.length; i += 3)
    await Promise.all(ranked.slice(i, i + 3).map((person, j) => enrichContact(domain, person.key, i + j < phones ? ['email', 'phone'] : ['email'], signal)));

  const withRole = (label: string) => ranked.filter((person) => person.buyingRole!.label === label).map((person) => person.key);
  const coverage = (role: string, label: string, question: string): Coverage =>
    withRole(label).length
      ? { role, status: 'searched', people: withRole(label), note: 'Title match only. No source shows this person in the role.' }
      : { role, status: 'searched', people: [], note: `“${question}” returned no current match.` };
  const first = ranked.find((person) => !person.needsReview) ?? ranked[0];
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
