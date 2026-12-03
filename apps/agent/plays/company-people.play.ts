/**
 * People the index matches to one company, from Crustdata's indexed people search.
 *
 * The list a server uses for an account's people page when it has no org chart provider. Each person
 * comes back as the index holds them: name, headline title, LinkedIn profile URL and a Crustdata-hosted
 * copy of the profile photo. Nothing here says which department a person is in, how senior they are,
 * or who they report to, and the caller must not derive any of that from the order of the list.
 *
 * One request, limited to profiles with a current position at the company's website domain. That is a
 * match, not proof of employment: an investor, a board member or an adviser lists the company as a current
 * position too, and so does someone whose profile was never updated. So each person also comes back with
 * the position the index holds at this domain (its title, function, seniority, employment type, start
 * date and whether it is the profile's main position) and how many employers the profile lists as current,
 * for the caller to tell staff from another affiliation. A search that refuses the employment fields is
 * run again without them, and those people come back with no position stated.
 *
 * The index decides the order, so for a company with more people than the limit this is the first part of
 * the list and not a ranking. The search charges per profile returned, about 0.01 to 0.02 credits each.
 *
 * Run locally, without saving a named play:
 *   deepline run plays/company-people.play.ts --max-credits 3 \
 *     --input '{"company_domain":"example.com","limit":100}'
 */

/** @mermaid
 * flowchart TD
 *   list["List the company's indexed people"] --> answer["Return the people found"]
 */
import deepline from 'deepline';

// The input schema is read from types declared in this file.
type CompanyPeopleInput = Record<string, unknown> & {
  /** The company's website domain, such as example.com. */
  company_domain: string;
  /** Most people to return, 1 to 200. Default 100. */
  limit?: number;
};

type CompanyPerson = {
  full_name: string;
  /** The profile's headline title, which may belong to another employer. */
  title: string | null;
  linkedin_url: string | null;
  location: string | null;
  /** Null when the index holds the profile without a photo. The link can expire, so copy the image. */
  photo_url: string | null;
  /** The current position the index holds at this company's domain. Null when it returned none. */
  position_title: string | null;
  position_started: string | null;
  /** The index's own reading of that position, such as Engineering and Director. Null when not returned. */
  position_function: string | null;
  position_seniority: string | null;
  position_employment_type: string | null;
  /** True when the index marks that position as the profile's main one. Null when it does not say. */
  position_is_default: boolean | null;
  /** True when the index returned a current position at this domain. Null when employment was not returned. */
  position_at_domain: boolean | null;
  /** How many employers the profile lists as current, this company included. Null when not returned. */
  current_employers: number | null;
};
type CompanyPeopleResult = {
  people: CompanyPerson[];
  /** False when the search had to be run without employment fields, so no position is stated for anyone. */
  employment_returned: boolean;
  /** How many profiles the index matches in all, when it says. `total_is_exact` is false for a lower bound. */
  total_count: number | null;
  total_is_exact: boolean | null;
  /** The limit the request that succeeded was made with. */
  limit: number;
  /** True when the index returned as many people as the limit, so there may be more. */
  limit_reached: boolean;
  miss_reason: string | null;
};

export const config = {
  name: 'company-people',
  description:
    "List the people Crustdata's indexed people search matches to a company's website domain. Returns each person's name, headline title, LinkedIn profile URL and profile photo link, with the current position the index holds at that domain and how many employers the profile lists as current. A match is not proof of employment. States no department or reporting line.",
};

type Json = Record<string, unknown>;
const record = (value: unknown): Json | null => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null);
const records = (value: unknown): Json[] => (Array.isArray(value) ? value.map(record).filter((item): item is Json => Boolean(item)) : []);
const str = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);

// Whether a request asks for employment: the whole experience family, or none. The family is asked for
// whole because a position does not always carry every field. Some hold the company's site as
// company_website and no company_website_domain, and a narrower list of paths would drop it.
type Employment = 'experience' | 'none';
type Listing = { profiles: Json[]; total: number | null; exact: boolean | null };
async function list(domain: string, limit: number, employment: Employment): Promise<Listing> {
  const execution = await deepline.tools.execute({
    staleAfterSeconds: 604_800,
    // A static id: Deepline addresses each call by its id and its input, so each retry is its own call.
    id: 'list',
    tool: 'crustdata_v3_person_search',
    input: {
      filters: { op: 'and' as const, conditions: [{ field: 'experience.employment_details.current.company_website_domain', type: '=' as const, value: domain }] },
      fields: ['basic_profile', 'social_handles', ...(employment === 'experience' ? ['experience'] : [])],
      limit,
    },
    description: 'List the company’s indexed people.',
  });
  const body = record(execution.toolResponse?.rawV2);
  const page = record(body?.data) ?? body;
  const total = typeof page?.total_count === 'number' ? page.total_count : null;
  return { profiles: records(page?.profiles), total, exact: total == null ? null : page?.total_count_relation == null ? null : page.total_count_relation === 'eq' };
}

// A host as the index writes it, without a scheme, a path or a leading www.
const host = (value: unknown) =>
  (str(value) ?? '')
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/^www\./, '')
    .split(/[/?#]/)[0];
// The positions a profile lists as current: a list under experience.employment_details.current, each with
// a title, function_category, seniority_level, employment_type, is_default and start_date, and the
// employer's site as company_website_domain, company_website, or both. Null when the search returned no
// employment for the profile.
// Whether a position is at the company: its domain or its site, reduced to the bare host, is exactly the domain.
const atCompany = (role: Json, domain: string) => host(role.company_website_domain) === domain || host(role.company_website) === domain;
function currentPositions(profile: Json): Json[] | null {
  const details = record(record(profile.experience)?.employment_details);
  if (!details || !('current' in details)) return null;
  const one = record(details.current);
  return one ? [one] : records(details.current);
}

export default async function (input: CompanyPeopleInput): Promise<CompanyPeopleResult> {
  const domain = String(input.company_domain ?? '').trim().toLowerCase();
  const wanted = Math.min(200, Math.max(1, Math.round(Number(input.limit) || 100)));
  if (!domain) return { people: [], employment_returned: false, total_count: null, total_is_exact: null, limit: wanted, limit_reached: false, miss_reason: 'needs_company_domain' };

  // @mermaid-node list in:"company_domain" out:"list"
  // The search may refuse the experience family or a large page, and a refusal does not say which. So it
  // is asked in order of what is wanted most: with employment and then without, first at the size asked and
  // then at fifty, the size the photo plays already use. Only the request that succeeds returns profiles,
  // and those are what is charged.
  const sizes = wanted > 50 ? [wanted, 50] : [wanted];
  const attempts = sizes.flatMap((size) => (['experience', 'none'] as Employment[]).map((mode): [number, Employment] => [size, mode]));
  let limit = wanted;
  let employment: Employment = 'none';
  let listing: Listing | null = null;
  let refused: unknown;
  for (const [size, mode] of attempts) {
    try {
      listing = await list(domain, size, mode);
      limit = size;
      employment = mode;
      break;
    } catch (error: unknown) {
      refused = error;
    }
  }
  if (!listing) throw refused;
  const profiles = listing.profiles;

  const seen = new Set<string>();
  const people: CompanyPerson[] = [];
  let stated = 0;
  for (const profile of profiles) {
    const basic = record(profile.basic_profile);
    const full_name = str(basic?.name);
    if (!full_name) continue;
    const linkedin_url = str(record(record(profile.social_handles)?.professional_network_identifier)?.profile_url);
    const key = (linkedin_url ?? full_name + '|' + (str(basic?.current_title) ?? '')).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const current = employment === 'none' ? null : currentPositions(profile);
    // A profile can hold two positions at the same company. The one it marks as its main position leads.
    const atDomain = (current ?? []).filter((role) => atCompany(role, domain));
    const here = atDomain.find((role) => role.is_default === true) ?? atDomain[0] ?? null;
    if (current) stated++;
    people.push({
      full_name,
      title: str(basic?.current_title),
      linkedin_url,
      // The index gives a location as an object with the text under `raw`.
      location: str(basic?.location) ?? str(record(basic?.location)?.raw),
      photo_url: str(basic?.profile_picture_permalink),
      position_title: here ? str(here.title) : null,
      position_started: here ? str(here.start_date) : null,
      position_function: here ? str(here.function_category) : null,
      position_seniority: here ? str(here.seniority_level) : null,
      position_employment_type: here ? str(here.employment_type) : null,
      position_is_default: here && typeof here.is_default === 'boolean' ? here.is_default : null,
      position_at_domain: current ? Boolean(here) : null,
      current_employers: current ? current.length : null,
    });
  }

  // @mermaid-node answer in:"list" out:"$output" show:"limit,limit_reached,employment_returned,miss_reason"
  return { people, employment_returned: stated > 0, total_count: listing.total, total_is_exact: listing.exact, limit, limit_reached: profiles.length >= limit, miss_reason: people.length ? null : 'no_indexed_people_for_domain' };
}
