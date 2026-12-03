// The people list a server uses when it has no org chart provider: who Deepline's people index lists at
// the company's website domain. It is a list and nothing more. The index states a name, a current title
// and a profile, so the rows carry no department, no tier and no manager, and nothing downstream may
// read a hierarchy into the order they arrive in.
import { playRef, ProviderError, runPlay } from './deepline.ts';
import type { OrgRow } from './store.ts';
import type { OrgChartResult } from './zoominfo.ts';

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
const brief = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 240);
const slug = (value: string) => value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// How many people one read asks the index for. Each person returned is charged, so this is also the
// spend limit for the list: about 0.01 to 0.02 Deepline credits a person.
export const peopleLimit = () => Math.min(200, Math.max(10, Number(process.env.DEEPLINE_PEOPLE_MAX_ROWS) || 100));

type Listed = { full_name?: unknown; title?: unknown; linkedin_url?: unknown; location?: unknown; photo_url?: unknown };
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
export function toRow(person: Listed): OrgRow | null {
  const name = text(person.full_name);
  if (!name) return null;
  const [first, ...rest] = name.split(/\s+/);
  return { id: rowId(person), name, firstName: first, lastName: rest.join(' '), title: text(person.title) ?? '', department: '', linkedinUrl: text(person.linkedin_url), location: text(person.location) };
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
      const row = toRow(person);
      if (!row) unnamed++;
      else if (rows.has(row.id)) repeated++;
      else {
        rows.set(row.id, row);
        const link = text(person.photo_url);
        if (link) photoLinks.set(row.id, link);
      }
    }
    if (!rows.size) return { status: 'unavailable', detail: `Deepline’s people index lists no one whose current employer has the website ${domain}.` };
    const asked = typeof output.limit === 'number' ? output.limit : limit;
    return {
      status: 'available',
      company: { id: domain, name: options.companyName ?? domain, website: domain },
      rows: [...rows.values()],
      // The index does not say how many people it holds for the company, only whether the list was cut off.
      totalReported: undefined,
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
