// People by what they do: a semantic search of professional profiles, for the buying-group specialist to
// use beside the role search (company-to-contact), which matches titles. It replaces none of it.
//
// The search is Exa's people search, run as Deepline's atomic `exa_search` tool with the organisation's
// connected Exa key: category "people", type "neural", a sentence about the work, and highlights. It is a
// tool and not a play, so there is no play file and no saved play to deploy, and it is run without
// --max-credits, which the CLI accepts for plays only. What one call can return is bounded by `numResults`,
// and how many calls a run makes by semanticSearchAllowance.
//
// Crustdata's own semantic person search was the first choice and is not used: Deepline rejects the
// `search` and `mode` fields of crustdata_v3_person_search before the request reaches Crustdata
// (VALIDATION_ERROR), and this server holds no Crustdata key of its own. A semantic question is never
// retried as a filter on titles or keywords. When the search cannot run, the result says so.
//
// Two things hold for everything a search returns.
//
// A profile is a retrieval result. It was ranked by how well its text fits a sentence. That says what the
// profile resembles and nothing about who owns, evaluates or approves anything.
//
// A profile is not an employee. Exa cannot be held to a company's domain: a category search does not
// take a domain filter, so the company is words in the query, and a profile says where its owner works
// by a company name. That is an association. So a profile becomes someone who can be published only by
// being matched to a person or a roster row that a lookup scoped to the account's domain already
// returned (placeLead). Everything else is a lead, and a lead is never written to the account's people.
import { ProviderError, runPlay } from './deepline.ts';
import { nonEmployee } from './people.ts';
import type { Account, Person, SemanticLead } from './store.ts';

export const SEMANTIC_SOURCE = 'Exa people search';
export const SEMANTIC_TOOL = 'exa_search';

type Json = Record<string, any>;
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
const brief = (value: unknown, max: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const slug = (value: string) => value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const nameKey = (first: string, last: string) => slug(first + ' ' + last);
const profileOf = (url?: string) => url?.match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1]?.toLowerCase();
const pageOf = (url?: string) => url?.match(/linkedin\.com\/company\/([^/?#)]+)/i)?.[1]?.toLowerCase();

// How many semantic searches one run may send to the provider, whatever comes of them.
export const semanticSearchAllowance = (env: NodeJS.ProcessEnv = process.env) => {
  const value = Number(env.RESEARCH_MAX_SEMANTIC_SEARCHES);
  return env.RESEARCH_MAX_SEMANTIC_SEARCHES !== undefined && Number.isInteger(value) && value >= 0 ? value : 4;
};
// How many profiles one search may ask for.
export const SEMANTIC_MAX_RESULTS = 10;
// The query as it is saved and compared: one line of plain words.
export const semanticQuery = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 300);

// ---------------------------------------------------------------- The request
export type SearchedCompany = { name?: string; domain: string; linkedinUrl?: string };
// The company goes in the sentence, because that is the only place a people search takes it. Exa's
// category searches are not to be combined with includeDomains or includeText, so neither is sent.
export const exaInput = (query: string, company: SearchedCompany, limit: number) => ({
  query: `${query.replace(/[.\s]+$/, '')}. Currently works at ${company.name ? `${company.name} (${company.domain})` : company.domain}.`,
  category: 'people' as const,
  type: 'neural' as const,
  numResults: Math.min(SEMANTIC_MAX_RESULTS, Math.max(1, Math.round(limit))),
  contents: { highlights: true },
});

// ---------------------------------------------------------------- Reading a profile
// Words a company name carries that say nothing about which company it is.
const FORM = new Set(['the', 'inc', 'incorporated', 'llc', 'ltd', 'limited', 'gmbh', 'corp', 'corporation', 'co', 'company', 'plc', 'ag', 'sa', 'bv', 'oy', 'ab']);
const nameWords = (value: string) => slug(value).split('-').filter((word) => word && !FORM.has(word));
// Whether two company names read as one: the same words, or one the leading words of the other, as “Zed”
// and “Zed Industries” are. Loose on purpose, and safe only because a name is never taken as employment.
export function sameCompanyName(a: string, b: string) {
  const [x, y] = [nameWords(a), nameWords(b)];
  if (!x.length || !y.length) return false;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.every((word, at) => long[at] === word);
}
// A position the profile's text marks as current, from its heading in the highlight:
//   ### Rust Engineer - [Zed Industries](https://www.linkedin.com/company/zeddotdev) (Current)
//   ### Team Lead - The Rust Project (Current)
function currentHeading(line: string) {
  const head = /^#{3,4}\s+(.+?)\s*\(Current\)\s*$/i.exec(line)?.[1];
  if (!head) return null;
  const linked = /^(.*)\s+-\s+\[([^\]]+)\]\(([^)\s]+)\)$/.exec(head);
  if (linked) return { title: linked[1].trim(), company: linked[2].trim(), page: pageOf(linked[3]) };
  const at = head.lastIndexOf(' - ');
  return at > 0 ? { title: head.slice(0, at).trim(), company: head.slice(at + 3).trim(), page: undefined } : null;
}
// What the profile says about a position: the lines under its heading, after the dates and before the
// department line or the next heading. Many positions say nothing, and then this is nothing.
function underHeading(lines: string[], at: number) {
  const said: string[] = [];
  for (const line of lines.slice(at + 1)) {
    if (/^(#|Department:|\.\.\.$)/.test(line)) break;
    // The dates of the position: “Aug 2025 - Present (1 year and 4 months)”, or years alone.
    if (!said.length && /^(?:[A-Z][a-z]{2} )?\d{4} - /.test(line)) continue;
    said.push(line.replace(/^[-*•]\s+/, ''));
  }
  // A list of duties runs long. It is cut at a word, and shown as cut.
  const whole = brief(said.join('; '), 2000);
  return whole.length > 320 ? whole.slice(0, 320).replace(/\s+\S*$/, '') + '…' : whole || undefined;
}

// The profiles one search returned, each reduced to what a lead keeps. A result with no name is dropped.
export function exaLeads(results: unknown, company: SearchedCompany): SemanticLead[] {
  const names = [company.name, company.domain.split('.')[0]].filter((name): name is string => Boolean(name));
  const page = pageOf(company.linkedinUrl);
  const ours = (name?: string) => Boolean(name && names.some((known) => sameCompanyName(name, known)));
  const leads: SemanticLead[] = [];
  const seen = new Set<string>();
  for (const result of Array.isArray(results) ? (results as Json[]) : []) {
    if (!result || typeof result !== 'object') continue;
    const entities: Json[] = Array.isArray(result.entities) ? result.entities : [];
    const entity: Json = entities.find((item) => item?.type === 'person')?.properties ?? {};
    const name = text(entity.name) ?? text(result.title);
    if (!name) continue;
    const handle = text(result.url)?.match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1];
    const key = (handle ?? name).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const [first, ...rest] = name.split(/\s+/);
    const highlights: unknown[] = Array.isArray(result.highlights) ? result.highlights : [];
    const lines: string[] = highlights
      .filter((part): part is string => typeof part === 'string')
      .join('\n')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    // The position at this company, as the profile's text marks it: by the company's own page when the
    // heading links it, otherwise by the company's name.
    const headings = lines.flatMap((line, at) => {
      const heading = currentHeading(line);
      return heading ? [{ at, heading }] : [];
    });
    const byPage = page ? headings.find((entry) => entry.heading.page === page) : undefined;
    const marked = byPage ?? headings.find((entry) => ours(entry.heading.company));
    // The same position in the provider's structured record of the profile: no end date, at the company.
    const history: Json[] = Array.isArray(entity.workHistory) ? entity.workHistory : [];
    const held = history.find((job) => job && job.dates?.to == null && ours(text(job.company?.name)));
    const stated: SemanticLead['stated'] = marked
      ? { title: marked.heading.title || text(held?.title), company: marked.heading.company, since: text(held?.dates?.from)?.slice(0, 10), by: byPage ? 'company page' : 'company name' }
      : held
        ? { title: text(held.title), company: text(held.company?.name)!, since: text(held.dates?.from)?.slice(0, 10), by: 'company name' }
        : undefined;
    leads.push({
      rank: leads.length + 1,
      name,
      firstName: text(entity.firstName) ?? first,
      lastName: text(entity.lastName) ?? rest.join(' '),
      linkedinUrl: handle ? `https://www.linkedin.com/in/${handle}` : undefined,
      location: text(entity.location),
      // The line a profile leads with, under the name.
      headline: lines[0]?.startsWith('# ') && lines[1] && !lines[1].startsWith('#') ? brief(lines[1], 160) : undefined,
      stated,
      profileSays: marked ? underHeading(lines, marked.at) : undefined,
    });
  }
  return leads;
}

// ---------------------------------------------------------------- The search
export type SemanticSearch =
  // The search ran. `leads` may be empty.
  | { status: 'ranked'; leads: SemanticLead[] }
  // This server cannot run one as it is set up: no CLI, no Deepline key, or no Exa connection it may use.
  | { status: 'unavailable'; detail: string }
  // The search was sent and refused or failed.
  | { status: 'error'; detail: string };

export async function semanticLeads(query: string, company: SearchedCompany, limit: number, signal?: AbortSignal): Promise<SemanticSearch> {
  try {
    // No maxCredits: `deepline run <tool>` takes no --max-credits. The call is bounded by numResults.
    const { output } = await runPlay(SEMANTIC_TOOL, exaInput(query, company, limit), ['results'], { signal, timeoutSeconds: 60 });
    if (!Array.isArray(output.results)) return { status: 'error', detail: 'The semantic people search answered without a list of results.' };
    return { status: 'ranked', leads: exaLeads(output.results, company).slice(0, SEMANTIC_MAX_RESULTS) };
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    const known = error instanceof ProviderError;
    if (known && ['cli_missing', 'not_configured', 'not_permitted'].includes(error.code)) return { status: 'unavailable', detail: error.message };
    return { status: 'error', detail: known ? error.message : 'The semantic people search failed: ' + brief((error as Error).message, 240) };
  }
}

// ---------------------------------------------------------------- Whether a profile is someone on the account
// Where a returned profile stands against what the account's own lookups hold.
//   person    it is a person already on the account, whose record carries evidence of current employment
//   roster    it is an org chart row that confirms the person works here, and can be published from the row
//   lead      nothing scoped to the account's domain confirms them. Not a candidate
//   left_out  the profile itself shows no current position at the company
// A match is made on the LinkedIn profile, which is exact. A match on the name alone needs all of: the
// profile stating a current position at the company, one person or one row with that name, and no second
// profile that disagrees. Nothing here makes a person: the role search and the roster do that.
export type Placement = { at: 'person'; key: string; by: 'profile' | 'name' } | { at: 'roster'; rowId: string; by: 'profile' | 'name' } | { at: 'lead'; reason: string } | { at: 'left_out'; reason: string };
const verified = (person: Person) => person.evidence.company.length > 0 && !person.needsReview;
export function placeLead(account: Account, lead: SemanticLead): Placement {
  const profile = profileOf(lead.linkedinUrl);
  const name = nameKey(lead.firstName, lead.lastName);
  const company = account.identity.name ?? account.domain;
  const clash = (other?: string) => Boolean(profile && profileOf(other) && profileOf(other) !== profile);

  const people = Object.values(account.people);
  const sameProfile = profile ? people.find((person) => profileOf(person.linkedinUrl) === profile) : undefined;
  const named = people.filter((person) => nameKey(person.firstName, person.lastName) === name);
  const person = sameProfile ?? (lead.stated && named.length === 1 && !clash(named[0].linkedinUrl) ? named[0] : undefined);
  if (person && verified(person)) return { at: 'person', key: person.key, by: sameProfile ? 'profile' : 'name' };
  if (person)
    return { at: 'lead', reason: `Matches ${person.name} (${person.key}) on the account, whose record ${person.needsReview ? 'is marked as needing review' : 'holds no evidence of current employment'}. That does not confirm they work at ${company}.` };

  const rows = account.orgChart.status === 'available' ? account.orgChart.rows : [];
  const rowProfile = profile ? rows.find((row) => profileOf(row.linkedinUrl) === profile) : undefined;
  const rowsNamed = rows.filter((row) => nameKey(row.firstName, row.lastName) === name);
  const row = rowProfile ?? (lead.stated && rowsNamed.length === 1 && !clash(rowsNamed[0].linkedinUrl) ? rowsNamed[0] : undefined);
  if (row) {
    const by = rowProfile ? ('profile' as const) : ('name' as const);
    const joined = row.personKey ? account.people[row.personKey] : undefined;
    if (joined && verified(joined)) return { at: 'person', key: joined.key, by };
    // A ZoomInfo row is the provider's record of the person at the company. A row of a people list is a
    // match, and only one the index confirms on the staff stands for employment (see publishPerson).
    if (account.orgChart.provider !== 'deepline' || (row.employment?.status === 'current' && !nonEmployee(row.employment.employmentType))) return { at: 'roster', rowId: row.id, by };
    return { at: 'lead', reason: `On the people list as row ${row.id}, which does not confirm a place on the staff. ${row.employment?.detail ?? 'The index returned no position at the company.'}` };
  }

  if (!lead.stated) return { at: 'left_out', reason: `The profile shows no current position at ${company}.` };
  if (named.length || rowsNamed.length) return { at: 'lead', reason: `Shares a name with someone on the account, and nothing ties this profile to them: the profiles differ, or the name is not unique there.` };
  return { at: 'lead', reason: `No lookup scoped to ${account.domain} has returned this person. The profile names “${lead.stated.company}” as a current employer, by ${lead.stated.by}. That is a name on a profile, not confirmed employment.` };
}
