/**
 * Profile photo for one person.
 *
 * Part of person enrichment for account research. Give it the person's
 * LinkedIn profile URL, or their name and company domain, or both. It returns
 * every photo it found as a candidate, each with the profile it came from, so
 * the caller can confirm it is the same person before using the picture.
 *
 * Three sources, cheapest answer first, each tried only while no photo has
 * been found:
 *
 * 1. HarvestAPI reads the LinkedIn profile itself (needs the URL). LinkedIn
 *    hides many photos from readers outside the member's network, so a profile
 *    with no photo here often has one.
 * 2. Crustdata's indexed people search (needs name and company domain) returns
 *    a Crustdata-hosted copy of the profile photo with the profile's URL.
 * 3. Context.dev People Enrich returns `avatar_url` when it has one. The field
 *    is optional: a matched person can come back without it.
 *
 * A source that returns no photo has not shown the person has none.
 *
 * Run locally, without saving a named play:
 *   deepline run plays/person-profile-photo.play.ts --max-credits 1 \
 *     --input '{"linkedin_url":"https://www.linkedin.com/in/ada-lovelace","first_name":"Ada","last_name":"Lovelace","company_domain":"example.com"}'
 */

/** @mermaid
 * flowchart TD
 *   profile["Read the LinkedIn profile"] --> index["Search the company's indexed people"]
 *   index --> enrich["Ask Context.dev for an avatar"]
 *   enrich --> answer["Return photo candidates"]
 */
import deepline from 'deepline';

// The input schema is read from types declared in this file.
type PersonProfilePhotoInput = Record<string, unknown> & {
  /** The person's LinkedIn profile URL, such as https://www.linkedin.com/in/ada-lovelace. */
  linkedin_url?: string;
  first_name?: string;
  last_name?: string;
  /** The employer's website domain, such as example.com. Needed to look a person up by name. */
  company_domain?: string;
  /** Limit the sources tried, to fill a gap another lookup left: any of "profile", "index", "enrich". Default: all, in that order. */
  sources?: string[];
};

type Candidate = {
  source: 'harvestapi_get_profile' | 'crustdata_v3_person_search' | 'contextdev_post_people_enrich';
  /** The LinkedIn profile this photo belongs to, when the source names it. */
  linkedin_url: string | null;
  full_name: string | null;
  title: string | null;
  /** The link can expire or move, so copy the image. Null when the source holds the profile without a photo. */
  photo_url: string | null;
  /** Context.dev only: its match status and 0 to 100 score, and the employers on roles it marks current. */
  match_status?: string | null;
  match_score?: number | null;
  current_companies?: string[];
  /** How the source matched the person: the profile itself, an exact name at the company, or a looser match. */
  matched_by: 'profile_url' | 'exact_name_at_company' | 'name_words_at_company' | 'provider_match';
};
type Attempt = { source: Candidate['source']; outcome: 'photo' | 'no_photo_returned' | 'no_match' | 'skipped' | 'error'; detail?: string };

type PersonProfilePhotoResult = {
  /** Every photo found, in the order the sources were tried. Empty when none returned one. */
  candidates: Candidate[];
  /** What each source did, including the ones that returned nothing. */
  attempts: Attempt[];
  photo_found: boolean;
  miss_reason: string | null;
};

export const config = {
  name: 'person-profile-photo',
  description:
    "Find a person's profile photo from their LinkedIn profile URL, or their name and company domain. Tries the LinkedIn profile, then Crustdata's indexed people search, then Context.dev. Returns each photo with the profile it belongs to so the caller can check it is the same person. Copy the image: links expire.",
};

type Json = Record<string, unknown>;
const record = (value: unknown): Json | null => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null);
const records = (value: unknown): Json[] => (Array.isArray(value) ? value.map(record).filter((item): item is Json => Boolean(item)) : []);
const str = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);
const raw = (execution: { toolResponse?: { rawV2?: unknown } }) => {
  const body = record(execution.toolResponse?.rawV2);
  return record(body?.data) ?? body;
};
const failure = (error: unknown) => String((error as Error)?.message ?? error).slice(0, 160);

function profileUrl(input: string): string | null {
  const handle = input.match(/linkedin\.com\/in\/([^/?#\s]+)/i)?.[1];
  return handle ? `https://www.linkedin.com/in/${handle}` : null;
}

// 1. The LinkedIn profile. The smallest rendition of 200px or more, never LinkedIn's placeholder silhouette.
async function fromProfile(url: string): Promise<{ candidate: Candidate | null; attempt: Attempt }> {
  const source = 'harvestapi_get_profile' as const;
  try {
    const execution = await deepline.tools.execute({
      staleAfterSeconds: 2_592_000,
      id: 'profile',
      tool: 'harvestapi_get_profile',
      // The abbreviated profile carries the photo and costs less.
      input: { url, main: 'true' },
      description: 'Read the LinkedIn profile for its photo.',
    });
    const body = record(execution.toolResponse?.rawV2);
    const profile = record(body?.element) ?? record(record(body?.data)?.element);
    if (!profile || !str(profile.publicIdentifier)) return { candidate: null, attempt: { source, outcome: 'no_match' } };
    const picture = record(profile.profilePicture);
    const sizes = records(picture?.sizes)
      .filter((size) => str(size.url) && typeof size.width === 'number')
      .sort((a, b) => (a.width as number) - (b.width as number));
    const photo = str((sizes.find((size) => (size.width as number) >= 200) ?? sizes[sizes.length - 1])?.url) ?? str(profile.photo) ?? str(picture?.url);
    if (!photo || /ghost|static\.licdn\.com/i.test(photo)) return { candidate: null, attempt: { source, outcome: 'no_photo_returned' } };
    const position = records(profile.currentPosition)[0];
    return {
      candidate: {
        source,
        linkedin_url: str(profile.linkedinUrl) ?? `https://www.linkedin.com/in/${str(profile.publicIdentifier)}`,
        full_name: [str(profile.firstName), str(profile.lastName)].filter(Boolean).join(' ') || null,
        title: str(position?.position) ?? str(profile.headline),
        photo_url: photo,
        matched_by: 'profile_url',
      },
      attempt: { source, outcome: 'photo' },
    };
  } catch (error: unknown) {
    return { candidate: null, attempt: { source, outcome: 'error', detail: failure(error) } };
  }
}

// 2. Crustdata's index: an exact name first, then every word of the name.
async function fromIndex(name: string, domain: string): Promise<{ candidates: Candidate[]; attempt: Attempt }> {
  const source = 'crustdata_v3_person_search' as const;
  // The index holds only people whose current employer has this website domain.
  const query = (type: 'in' | '(.)', value: string | string[]) => ({
    filters: {
      op: 'and' as const,
      conditions: [
        { field: 'experience.employment_details.current.company_website_domain', type: '=' as const, value: domain },
        { field: 'basic_profile.name', type, value },
      ],
    },
    fields: ['basic_profile', 'social_handles'],
    limit: 10,
  });
  try {
    let matched: Candidate['matched_by'] = 'exact_name_at_company';
    let profiles = records(
      raw(
        await deepline.tools.execute({
          staleAfterSeconds: 2_592_000,
          id: 'index_exact',
          tool: 'crustdata_v3_person_search',
          input: query('in', [name]),
          description: 'Find the person by exact name among the company’s indexed people.',
        }),
      )?.profiles,
    );
    if (!profiles.length) {
      // The index may hold a middle name or initial. Every word of the name must still appear.
      matched = 'name_words_at_company';
      profiles = records(
        raw(
          await deepline.tools.execute({
            staleAfterSeconds: 2_592_000,
            id: 'index_words',
            tool: 'crustdata_v3_person_search',
            input: query('(.)', name),
            description: 'Find the person by the words of their name among the company’s indexed people.',
          }),
        )?.profiles,
      );
    }
    if (!profiles.length) return { candidates: [], attempt: { source, outcome: 'no_match' } };
    // Every profile is returned, with or without a photo, so the caller can see when two people share the name.
    const candidates = profiles.map((profile): Candidate => {
      const basic = record(profile.basic_profile);
      const handles = record(record(profile.social_handles)?.professional_network_identifier);
      return { source, linkedin_url: str(handles?.profile_url), full_name: str(basic?.name), title: str(basic?.current_title), photo_url: str(basic?.profile_picture_permalink), matched_by: matched };
    });
    return { candidates, attempt: { source, outcome: candidates.some((candidate) => candidate.photo_url) ? 'photo' : 'no_photo_returned' } };
  } catch (error: unknown) {
    return { candidates: [], attempt: { source, outcome: 'error', detail: failure(error) } };
  }
}

// 3. Context.dev. `avatar_url` is optional in its response, so a match without one is not a statement about the person.
async function fromEnrich(input: { url: string | null; first: string | null; last: string | null; domain: string | null }): Promise<{ candidate: Candidate | null; attempt: Attempt }> {
  const source = 'contextdev_post_people_enrich' as const;
  try {
    const execution = await deepline.tools.execute({
      staleAfterSeconds: 2_592_000,
      id: 'enrich',
      tool: 'contextdev_post_people_enrich',
      input: {
        ...(input.url ? { social_urls: [input.url] } : {}),
        ...(input.first && input.last ? { name: { first: input.first, last: input.last } } : {}),
        ...(input.domain ? { company: { domain: input.domain } } : {}),
      },
      description: 'Ask Context.dev for the person’s avatar.',
    });
    const match = record(raw(execution)?.match);
    const person = record(match?.person);
    if (!person) return { candidate: null, attempt: { source, outcome: 'no_match' } };
    const name = record(person.name);
    const urls = (Array.isArray(person.social_urls) ? person.social_urls : []).map(str);
    const current = [record(person.current_role), ...records(person.experience).filter((role) => role.is_current === true)];
    const candidate: Candidate = {
      source,
      linkedin_url: urls.find((link) => link && /linkedin\.com\/in\//i.test(link)) ?? null,
      full_name: str(name?.full) ?? ([str(name?.first), str(name?.last)].filter(Boolean).join(' ') || null),
      title: str(record(person.current_role)?.title),
      // Optional in Context.dev's response: a matched person can come back without it.
      photo_url: str(person.avatar_url),
      matched_by: 'provider_match',
      match_status: str(match?.status),
      match_score: typeof match?.score === 'number' ? match.score : null,
      current_companies: [...new Set(current.map((role) => str(record(role?.organization)?.name)).filter((company): company is string => Boolean(company)))],
    };
    return { candidate, attempt: { source, outcome: candidate.photo_url ? 'photo' : 'no_photo_returned' } };
  } catch (error: unknown) {
    return { candidate: null, attempt: { source, outcome: 'error', detail: failure(error) } };
  }
}

export default async function (input: PersonProfilePhotoInput): Promise<PersonProfilePhotoResult> {
  const url = profileUrl(String(input.linkedin_url ?? ''));
  const first = str(input.first_name);
  const last = str(input.last_name);
  const domain = str(input.company_domain)?.toLowerCase() ?? null;
  const named = Boolean(first && last && domain);
  if (!url && !named) return { candidates: [], attempts: [], photo_found: false, miss_reason: 'needs_linkedin_url_or_name_and_company_domain' };

  const wanted = Array.isArray(input.sources) && input.sources.length ? input.sources.map(String) : ['profile', 'index', 'enrich'];
  const candidates: Candidate[] = [];
  const attempts: Attempt[] = [];
  const hasPhoto = () => candidates.some((candidate) => candidate.photo_url);

  // @mermaid-node profile in:"url" out:"profile"
  const profile =
    url && wanted.includes('profile') ? await fromProfile(url) : { candidate: null, attempt: { source: 'harvestapi_get_profile' as const, outcome: 'skipped' as const, detail: url ? 'not_requested' : 'no_linkedin_url' } };
  attempts.push(profile.attempt);
  if (profile.candidate) candidates.push(profile.candidate);

  // @mermaid-node index in:"profile" out:"index"
  const index =
    !hasPhoto() && named && wanted.includes('index')
      ? await fromIndex(`${first} ${last}`, domain!)
      : { candidates: [], attempt: { source: 'crustdata_v3_person_search' as const, outcome: 'skipped' as const, detail: hasPhoto() ? 'photo_already_found' : named ? 'not_requested' : 'no_name_and_company_domain' } };
  attempts.push(index.attempt);
  candidates.push(...index.candidates);

  // @mermaid-node enrich in:"index" out:"enrich"
  const enrich =
    !hasPhoto() && wanted.includes('enrich')
      ? await fromEnrich({ url, first, last, domain })
      : { candidate: null, attempt: { source: 'contextdev_post_people_enrich' as const, outcome: 'skipped' as const, detail: hasPhoto() ? 'photo_already_found' : 'not_requested' } };
  attempts.push(enrich.attempt);
  if (enrich.candidate) candidates.push(enrich.candidate);

  // @mermaid-node answer in:"enrich" out:"$output" show:"photo_found,miss_reason"
  return { candidates, attempts, photo_found: hasPhoto(), miss_reason: hasPhoto() ? null : 'no_source_returned_a_photo' };
}
