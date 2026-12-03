/**
 * Profile photos for a batch of named people at one company.
 *
 * The bulk half of photo enrichment for account research: an org chart lists
 * people by name with no profile URL, so this play looks a batch of them up in
 * Crustdata's indexed people search, limited to people whose current employer
 * has the company's website domain. Each hit carries the person's LinkedIn
 * profile URL, title and a Crustdata-hosted copy of their profile photo.
 *
 * Names are searched exactly, five to a request, and a name with no exact hit
 * is searched once more by its words, which finds a profile that adds a middle
 * name or initial. The search charges per profile returned, about 0.01 to 0.02
 * credits each, and nothing for a name it does not find.
 *
 * Every profile found is returned, including two people who share a name, so
 * the caller decides which one, if any, is the person it asked about. A
 * profile without a photo is returned too: the index not holding one is not a
 * statement about the person.
 *
 * Run locally, without saving a named play:
 *   deepline run plays/company-people-photos.play.ts --max-credits 2 \
 *     --input '{"company_domain":"example.com","names":["Ada Lovelace","Grace Hopper"]}'
 */

/** @mermaid
 * flowchart TD
 *   exact["Search exact names at the company"] --> words["Search missed names by their words"]
 *   words --> answer["Return the profiles found"]
 */
import deepline from 'deepline';

// The input schema is read from types declared in this file.
type CompanyPeoplePhotosInput = Record<string, unknown> & {
  /** The company's website domain, such as example.com. */
  company_domain: string;
  /** Full names to look up, at most 25. */
  names: string[];
};

type Profile = {
  /** The name from the input this profile answers. */
  query_name: string;
  full_name: string | null;
  title: string | null;
  linkedin_url: string | null;
  /** Null when the index holds the profile without a photo. */
  photo_url: string | null;
  matched_by: 'exact_name_at_company' | 'name_words_at_company';
};
type CompanyPeoplePhotosResult = {
  profiles: Profile[];
  /** Names the index returned no profile for at this company. */
  unmatched: string[];
  names_searched: number;
};

export const config = {
  name: 'company-people-photos',
  description:
    "Find LinkedIn profile URLs and profile photos for a batch of named people at one company, from Crustdata's indexed people search limited to the company's website domain. Returns every profile found for each name so the caller can reject ambiguous matches. Copy the images.",
};

type Json = Record<string, unknown>;
const record = (value: unknown): Json | null => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null);
const records = (value: unknown): Json[] => (Array.isArray(value) ? value.map(record).filter((item): item is Json => Boolean(item)) : []);
const str = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);
const fold = (value: string) => value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const profilesOf = (execution: { toolResponse?: { rawV2?: unknown } }) => {
  const body = record(execution.toolResponse?.rawV2);
  return records((record(body?.data) ?? body)?.profiles);
};
const read = (profile: Json, query_name: string, matched_by: Profile['matched_by']): Profile => {
  const basic = record(profile.basic_profile);
  return {
    query_name,
    full_name: str(basic?.name),
    title: str(basic?.current_title),
    linkedin_url: str(record(record(profile.social_handles)?.professional_network_identifier)?.profile_url),
    photo_url: str(basic?.profile_picture_permalink),
    matched_by,
  };
};

type AtCompany = { field: string; type: '='; value: string };

// The search silently ignores an `in` list longer than five, so names go five at a time.
async function searchExact(names: string[], atCompany: AtCompany): Promise<Profile[]> {
  const found: Profile[] = [];
  for (let at = 0; at < names.length; at += 5) {
    const group = names.slice(at, at + 5);
    const execution = await deepline.tools.execute({
      staleAfterSeconds: 2_592_000,
      id: 'exact',
      tool: 'crustdata_v3_person_search',
      input: { filters: { op: 'and' as const, conditions: [atCompany, { field: 'basic_profile.name', type: 'in' as const, value: group }] }, fields: ['basic_profile', 'social_handles'], limit: 50 },
      description: 'Search exact names among the company’s indexed people.',
    });
    for (const profile of profilesOf(execution)) {
      const name = fold(str(record(profile.basic_profile)?.name) ?? '');
      const asked = group.find((candidate) => fold(candidate) === name);
      if (asked) found.push(read(profile, asked, 'exact_name_at_company'));
    }
  }
  return found;
}

// One request per missed name. Every word of the name must appear in the profile's name.
async function searchWords(names: string[], atCompany: AtCompany): Promise<Profile[]> {
  const found: Profile[] = [];
  for (const name of names) {
    const execution = await deepline.tools.execute({
      staleAfterSeconds: 2_592_000,
      id: 'words',
      tool: 'crustdata_v3_person_search',
      input: { filters: { op: 'and' as const, conditions: [atCompany, { field: 'basic_profile.name', type: '(.)' as const, value: name }] }, fields: ['basic_profile', 'social_handles'], limit: 5 },
      description: 'Search a missed name by its words among the company’s indexed people.',
    });
    for (const profile of profilesOf(execution)) found.push(read(profile, name, 'name_words_at_company'));
  }
  return found;
}

export default async function (input: CompanyPeoplePhotosInput): Promise<CompanyPeoplePhotosResult> {
  const domain = String(input.company_domain ?? '').trim().toLowerCase();
  const names = [...new Set((Array.isArray(input.names) ? input.names : []).map((name) => String(name ?? '').trim()).filter(Boolean))].slice(0, 25);
  if (!domain || !names.length) return { profiles: [], unmatched: names, names_searched: 0 };
  const atCompany: AtCompany = { field: 'experience.employment_details.current.company_website_domain', type: '=', value: domain };

  // @mermaid-node exact in:"names" out:"exact"
  const exact = await searchExact(names, atCompany);

  // @mermaid-node words in:"exact" out:"words"
  const words = await searchWords(names.filter((name) => !exact.some((profile) => profile.query_name === name)), atCompany);

  const profiles = [...exact, ...words];
  // @mermaid-node answer in:"words" out:"$output" show:"names_searched,unmatched"
  return { profiles, unmatched: names.filter((name) => !profiles.some((profile) => profile.query_name === name)), names_searched: names.length };
}
