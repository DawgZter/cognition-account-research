// The people list a server uses when it has no org chart provider: who Deepline's people index matches to
// the company's website domain. It is a list and nothing more. The index states a name, a headline title
// and a profile, so the rows carry no department, no tier and no manager, and nothing downstream may
// read a hierarchy into the order they arrive in.
//
// A match is not an employee. The index matches every profile with a current position at the domain, which
// takes in investors, board members and advisers, and profiles nobody updated. Each row therefore records
// what the index returned about the position (`employment`), so the page can list current employees apart
// from matches it cannot confirm.
import { playRef, ProviderError, runPlay } from './deepline.ts';
import type { Employment, OrgRow } from './store.ts';
import type { OrgChartResult } from './zoominfo.ts';

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
const brief = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 240);
const slug = (value: string) => value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// How many people one read asks the index for. Each person returned is charged, so this is also the
// spend limit for the list: about 0.01 to 0.02 Deepline credits a person.
export const peopleLimit = () => Math.min(200, Math.max(10, Number(process.env.DEEPLINE_PEOPLE_MAX_ROWS) || 100));

type Listed = {
  full_name?: unknown;
  title?: unknown;
  linkedin_url?: unknown;
  location?: unknown;
  photo_url?: unknown;
  position_title?: unknown;
  position_started?: unknown;
  position_function?: unknown;
  position_seniority?: unknown;
  position_employment_type?: unknown;
  position_is_default?: unknown;
  position_at_domain?: unknown;
  current_employers?: unknown;
};
const sameTitle = (a: string, b: string) => slug(a) === slug(b);
// Employment types that say a person is engaged by a company without being employed by it. These are
// values of the index's own employment_type field for the position, matched whole. A title is never read
// for this: “Maintenance Contractor” on a full-time position is staff, and any title on a position the
// index types as Contract is not.
const NON_EMPLOYEE = new Set(['contract', 'contractor', 'independent contractor', 'freelance', 'freelancer']);
export const nonEmployee = (type?: string) => NON_EMPLOYEE.has((type ?? '').trim().toLowerCase().replace(/[\s_-]+/g, ' '));
// What the index returned about this person's position at the company, and what that makes them. The test
// is which employer the profile's main position belongs to, never what a title says: an investor and an
// engineer are told apart by where their main role sits, not by the word.
//   current       the index returned a position at the domain, and it is the profile's main one: the one
//                 the index marks as default, the only current employer, or the one the headline title names
//   affiliated    the index returned a position at the domain that is not a place on the staff: the main
//                 position is elsewhere, or the position's employment type is contract or freelance
//   unconfirmed   the index returned no position at the domain, so the match is all there is
export function employmentOf(person: Listed, domain: string): Employment {
  const headline = text(person.title);
  const positionTitle = text(person.position_title);
  const since = text(person.position_started)?.slice(0, 10);
  const employers = typeof person.current_employers === 'number' && person.current_employers >= 0 ? person.current_employers : undefined;
  // A list saved by an earlier version of the play, or a search that refused the employment fields.
  if (person.position_at_domain == null || employers === undefined)
    return { status: 'unconfirmed', detail: `Matched the index’s search for people with a current position at ${domain}. The index returned no position to confirm it.` };
  if (person.position_at_domain !== true)
    return { status: 'unconfirmed', detail: `Matched the index’s search for ${domain}, but none of the ${employers} current ${employers === 1 ? 'position' : 'positions'} it returned is at that domain.`, currentEmployers: employers };
  const stated = { positionTitle, since, function: text(person.position_function), seniority: text(person.position_seniority), employmentType: text(person.position_employment_type), currentEmployers: employers };
  const position = positionTitle ? `“${positionTitle}”` : 'a position with no title';
  const from = since ? `, since ${since}` : '';
  const others = employers > 1 ? ` ${employers - 1} other current ${employers === 2 ? 'position is' : 'positions are'} listed.` : '';
  // A position the index types as contract or freelance is work for the company and not employment by it,
  // even when it is the person's main or only position. The type is kept, so the page can show it.
  if (nonEmployee(stated.employmentType))
    return { status: 'affiliated', detail: `The index lists ${position} at ${domain}${from} with the employment type “${stated.employmentType}”.${others} That is a contract or freelance engagement with the company, not a place on its staff.`, ...stated };
  // Where the signals disagree, the affiliation wins: a position the index marks as not the main one is not
  // a place on the staff, even when it is the only current position returned.
  if (person.position_is_default === false)
    return {
      status: 'affiliated',
      detail: `The index lists ${position} at ${domain}${from} and marks it as not this person’s main position${headline && !(positionTitle && sameTitle(headline, positionTitle)) ? ` (the profile leads with “${headline}”)` : ''}.${others} That is an affiliation such as an investor, a board member, an adviser or a second role, not a place on the staff.`,
      ...stated,
    };
  if (person.position_is_default === true) return { status: 'current', detail: `The index lists ${position} at ${domain}${from} and marks it as this person’s main position.${others}`, ...stated };
  if (employers <= 1) return { status: 'current', detail: `The index lists ${position} at ${domain}${from} as this person’s only current position.`, ...stated };
  // The index does not always say which position is the main one. The headline title then decides.
  if (person.position_is_default == null && headline && positionTitle && sameTitle(headline, positionTitle))
    return { status: 'current', detail: `The index lists ${position} at ${domain}${from}, and it is the title the profile leads with.${others}`, ...stated };
  return {
    status: 'affiliated',
    detail: `The index lists ${position} at ${domain}${from} among ${employers} current positions, and this person’s main position is elsewhere${headline ? ` (“${headline}”)` : ''}. That is an affiliation such as an investor, a board member, an adviser or a second role, not a place on the staff.`,
    ...stated,
  };
}

// A row id that stays the same from one read to the next, so a portrait saved for a person is kept.
const rowId = (person: Listed) => {
  const handle = text(person.linkedin_url)?.match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1];
  let decoded = handle ?? '';
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    /* Keep the handle as written. */
  }
  return 'dl-' + (slug(decoded) || slug(text(person.full_name) ?? '') + '-' + slug(text(person.title) ?? '').slice(0, 24));
};
export function toRow(person: Listed, domain: string): OrgRow | null {
  const name = text(person.full_name);
  if (!name) return null;
  const [first, ...rest] = name.split(/\s+/);
  const employment = employmentOf(person, domain);
  // A current employee is shown with the title they hold here. A match keeps the title its profile leads
  // with, which is the job the person is known by.
  const title = (employment.status === 'current' ? employment.positionTitle : undefined) ?? text(person.title) ?? '';
  return { id: rowId(person), name, firstName: first, lastName: rest.join(' '), title, department: '', linkedinUrl: text(person.linkedin_url), location: text(person.location), employment };
}

// The list, plus the photo link the index holds for each row. The links are used once, to copy the
// images, and are never stored.
export type PeopleResult = OrgChartResult & { photoLinks?: Map<string, string> };
export async function companyPeople(domain: string, options: { companyName?: string; signal?: AbortSignal } = {}): Promise<PeopleResult> {
  const limit = peopleLimit();
  try {
    const play = await playRef('company-people.play.ts');
    const { output } = await runPlay(play, { company_domain: domain, limit }, ['people', 'limit_reached'], { signal: options.signal, timeoutSeconds: 150, maxCredits: Math.max(1, Math.ceil(limit * 0.03)) });
    const listed: Listed[] = Array.isArray(output.people) ? output.people : [];
    const rows = new Map<string, OrgRow>();
    const photoLinks = new Map<string, string>();
    let unnamed = 0;
    let repeated = 0;
    for (const person of listed) {
      const row = toRow(person, domain);
      if (!row) unnamed++;
      else if (rows.has(row.id)) repeated++;
      else {
        rows.set(row.id, row);
        const link = text(person.photo_url);
        if (link) photoLinks.set(row.id, link);
      }
    }
    if (!rows.size) return { status: 'unavailable', detail: `Deepline’s people index matches no one to a current position at ${domain}.` };
    const asked = typeof output.limit === 'number' ? output.limit : limit;
    return {
      status: 'available',
      company: { id: domain, name: options.companyName ?? domain, website: domain },
      rows: [...rows.values()],
      // How many profiles the index matches in all, when it says. An earlier version of the play did not ask.
      totalReported: typeof output.total_count === 'number' && output.total_count >= rows.size ? output.total_count : undefined,
      filter: undefined,
      truncated: output.limit_reached === true,
      fetched: { limit: asked, pages: 1, returned: listed.length, unique: rows.size, repeated, unnamed, order: 'index order' },
      photoLinks,
    };
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    const known = error instanceof ProviderError;
    return { status: known && ['cli_missing', 'not_configured', 'play_missing'].includes(error.code) ? 'unavailable' : 'error', detail: known ? error.message : 'The Deepline people list failed: ' + brief((error as Error).message) };
  }
}
