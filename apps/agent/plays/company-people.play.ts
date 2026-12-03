/**
 * People who currently work at one company, from Crustdata's indexed people search.
 *
 * The list a server uses for an account's people page when it has no org chart provider. Each person
 * comes back as the index holds them: name, current title, LinkedIn profile URL and a Crustdata-hosted
 * copy of the profile photo. Nothing here says which department a person is in, how senior they are,
 * or who they report to, and the caller must not derive any of that from the order of the list.
 *
 * One request, limited to people whose current employer has the company's website domain. The index
 * decides the order, so for a company with more people than the limit this is the first part of the
 * list and not a ranking. The search charges per profile returned, about 0.01 to 0.02 credits each.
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
  title: string | null;
  linkedin_url: string | null;
  location: string | null;
  /** Null when the index holds the profile without a photo. The link can expire, so copy the image. */
  photo_url: string | null;
};
type CompanyPeopleResult = {
  people: CompanyPerson[];
  /** The limit the request that succeeded was made with. */
  limit: number;
  /** True when the index returned as many people as the limit, so there may be more. */
  limit_reached: boolean;
  miss_reason: string | null;
};

export const config = {
  name: 'company-people',
  description:
    "List people who currently work at a company, from Crustdata's indexed people search limited to the company's website domain. Returns each person's name, current title, LinkedIn profile URL and profile photo link. States no department, seniority or reporting line.",
};

type Json = Record<string, unknown>;
const record = (value: unknown): Json | null => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null);
const records = (value: unknown): Json[] => (Array.isArray(value) ? value.map(record).filter((item): item is Json => Boolean(item)) : []);
const str = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);

async function list(domain: string, limit: number): Promise<Json[]> {
  const execution = await deepline.tools.execute({
    staleAfterSeconds: 604_800,
    // A static id: Deepline addresses each call by its id and its input, so the smaller retry is its own call.
    id: 'list',
    tool: 'crustdata_v3_person_search',
    input: {
      filters: { op: 'and' as const, conditions: [{ field: 'experience.employment_details.current.company_website_domain', type: '=' as const, value: domain }] },
      fields: ['basic_profile', 'social_handles'],
      limit,
    },
    description: 'List the company’s indexed people.',
  });
  const body = record(execution.toolResponse?.rawV2);
  return records((record(body?.data) ?? body)?.profiles);
}

export default async function (input: CompanyPeopleInput): Promise<CompanyPeopleResult> {
  const domain = String(input.company_domain ?? '').trim().toLowerCase();
  const wanted = Math.min(200, Math.max(1, Math.round(Number(input.limit) || 100)));
  if (!domain) return { people: [], limit: wanted, limit_reached: false, miss_reason: 'needs_company_domain' };

  // @mermaid-node list in:"company_domain" out:"list"
  let limit = wanted;
  let profiles: Json[];
  try {
    profiles = await list(domain, limit);
  } catch (error: unknown) {
    // The search may refuse a large page. Fifty is the size the photo plays already use.
    if (limit <= 50) throw error;
    limit = 50;
    profiles = await list(domain, limit);
  }

  const seen = new Set<string>();
  const people: CompanyPerson[] = [];
  for (const profile of profiles) {
    const basic = record(profile.basic_profile);
    const full_name = str(basic?.name);
    if (!full_name) continue;
    const linkedin_url = str(record(record(profile.social_handles)?.professional_network_identifier)?.profile_url);
    const key = (linkedin_url ?? full_name + '|' + (str(basic?.current_title) ?? '')).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    people.push({ full_name, title: str(basic?.current_title), linkedin_url, location: str(basic?.location), photo_url: str(basic?.profile_picture_permalink) });
  }

  // @mermaid-node answer in:"list" out:"$output" show:"limit,limit_reached,miss_reason"
  return { people, limit, limit_reached: profiles.length >= limit, miss_reason: people.length ? null : 'no_indexed_people_for_domain' };
}
