// ZoomInfo department and tier facts, read with the credential ZoomInfo's own CLI saved on this machine.
// The CLI resolves the company and refreshes the saved sign-in. The org chart comes from ZoomInfo's API directly.
// The token stays in this process: it is never logged, stored with the account or sent to any other provider.
import { existsSync } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { execFile, ProviderError } from './deepline.ts';
import { sameSite } from './domain.ts';
import type { OrgRow } from './store.ts';

const API = 'https://api.zoominfo.com/gtm/data/v1/companies/org-chart/enrich';
const brief = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 240);

// What one read of the chart actually returned, so the page can state its totals honestly.
// `companyTotal` is everyone ZoomInfo lists at the company. `reported` is the part of it this read was scoped to.
export type Fetched = { limit: number; companyTotal?: number; reported?: number; pages: number; returned: number; unique: number; repeated: number; unnamed: number; order: string };
export type OrgChartResult =
  | { status: 'available'; company: { id: string; name: string; website: string }; rows: OrgRow[]; totalReported?: number; filter?: string; truncated: boolean; fetched: Fetched }
  | { status: 'unavailable' | 'error'; detail: string };

// ZOOMINFO_GTM_CLI, then `gtm` on PATH, then the copy npx keeps after `npx @zoominfo/gtm-ai-cli`.
export async function findCli(): Promise<string | null> {
  const configured = process.env.ZOOMINFO_GTM_CLI;
  if (configured) return existsSync(configured) ? configured : null;
  for (const dir of (process.env.PATH || '').split(delimiter)) if (dir && existsSync(join(dir, 'gtm'))) return join(dir, 'gtm');
  const cache = join(homedir(), '.npm', '_npx');
  const found: { path: string; time: number }[] = [];
  for (const entry of await readdir(cache).catch(() => [] as string[])) {
    const path = join(cache, entry, 'node_modules', '@zoominfo', 'gtm-ai-cli', 'dist', 'index.js');
    const info = await stat(path).catch(() => null);
    if (info) found.push({ path, time: info.mtimeMs });
  }
  return found.sort((a, b) => b.time - a.time)[0]?.path ?? null;
}
const runCli = (cli: string, args: string[], signal?: AbortSignal) =>
  cli.endsWith('.js') ? execFile(process.execPath, [cli, ...args], { signal, timeoutMs: 60_000 }) : execFile(cli, args, { signal, timeoutMs: 60_000 });

// Only a company whose listed website is exactly the requested domain is accepted.
export async function findCompany(domain: string, signal?: AbortSignal) {
  const cli = await findCli();
  if (!cli) throw new ProviderError('ZoomInfo’s gtm CLI was not found. Install @zoominfo/gtm-ai-cli or set ZOOMINFO_GTM_CLI.', 'cli_missing');
  const exit = await runCli(cli, ['companies', 'search', '--domain', 'https://' + domain, '--page-size', '5', '-f', 'json'], signal);
  let parsed: any = null;
  try {
    parsed = JSON.parse(exit.stdout);
  } catch {
    /* Reported below. */
  }
  if (exit.code !== 0 || !Array.isArray(parsed?.data))
    throw new ProviderError('ZoomInfo company search failed (' + (brief(exit.stderr.split('\n').filter(Boolean).at(-1)) || 'exit ' + exit.code) + '). Run `gtm auth login` if the saved sign-in has expired.');
  const match = parsed.data.find((company: any) => sameSite(company?.attributes?.website, domain));
  if (!match) return { company: null, seen: parsed.data.length as number };
  return { company: { id: String(match.id), name: String(match.attributes.name ?? ''), website: String(match.attributes.website) }, seen: parsed.data.length as number };
}

async function accessToken() {
  const file = process.env.ZOOMINFO_CREDENTIALS_FILE || join(homedir(), '.config', 'gtm-ai', 'credentials');
  const saved = await readFile(file, 'utf8').then(JSON.parse, () => null);
  if (typeof saved?.access_token !== 'string' || !saved.access_token)
    throw new ProviderError('No saved ZoomInfo sign-in was found. Run `gtm auth login` on this machine.', 'not_connected');
  return saved.access_token as string;
}

const numeric = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
// meta.page.total counts the rows on the page, so the number of pages comes from totalResults.
type Page = { rows: any[]; total?: number };
async function fetchPage(token: string, companyId: string, size: number, number: number, department: string | undefined, signal?: AbortSignal, sort?: string): Promise<Page> {
  const url = `${API}?${new URLSearchParams({ 'page[size]': String(size), 'page[number]': String(number), ...(sort ? { sort } : {}) })}`;
  const response = await fetch(url, {
    method: 'POST',
    signal,
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/vnd.api+json', accept: 'application/vnd.api+json' },
    body: JSON.stringify({ data: { type: 'OrgChartEnrich', attributes: { companyId, ...(department ? { department } : {}) } } }),
  });
  const body: any = await response.json().catch(() => null);
  if (!response.ok) {
    const reason = body?.errors?.[0]?.detail ?? body?.errors?.[0]?.title ?? body?.message ?? '';
    throw new ProviderError(`ZoomInfo org chart request returned ${response.status}${reason ? ': ' + brief(reason) : ''}.`, 'http_' + response.status);
  }
  return { rows: Array.isArray(body?.data) ? body.data : [], total: numeric(body?.meta?.totalResults) };
}
export const toRow = (item: any): OrgRow | null => {
  const a = item?.attributes;
  if (!a || (!a.firstName && !a.lastName)) return null;
  const name = [a.firstName, a.lastName].filter(Boolean).join(' ');
  return {
    id: String(item.id ?? name),
    name,
    firstName: a.firstName ?? '',
    lastName: a.lastName ?? '',
    title: a.title ?? '',
    department: a.department ?? '',
    jobFunction: a.jobFunction || undefined,
    // Tiers rank from 1. ZoomInfo sends 0 for a person it has not placed.
    tier: numeric(a.orgChartTier) || undefined,
    subTier: numeric(a.orgChartSubTier) || undefined,
    lastUpdated: a.lastUpdatedDate || undefined,
    accuracy: numeric(a.contactAccuracyScore),
  };
};

// Departments worth the row allowance when the whole company does not fit in it.
const ENGINEERING = /engineer|technical|technology|\bit\b|information|product|c-suite|executive/i;
const CORE_DEPARTMENTS = ['C-Suite', 'Engineering & Technical'];

// How many people one chart may hold. A company ZoomInfo lists within the allowance is read whole, every
// department. A larger one is narrowed to leadership and engineering, and cut at the allowance if still too big.
export const orgChartLimit = () => Math.max(25, Number(process.env.ZOOMINFO_ORG_CHART_MAX_ROWS) || 1000);

export async function orgChart(domain: string, options: { department?: string; signal?: AbortSignal } = {}): Promise<OrgChartResult> {
  // The saved sign-in belongs to the person at this machine, so a deployed server never uses it.
  if (process.env.VERCEL || process.env.ZOOMINFO_ORG_CHART === 'off')
    return { status: 'unavailable', detail: 'The ZoomInfo org chart uses a sign-in saved on a local machine and is turned off for this server.' };
  const limit = orgChartLimit();
  try {
    const { company, seen } = await findCompany(domain, options.signal);
    if (!company)
      return { status: 'unavailable', detail: seen ? `ZoomInfo returned ${seen} ${seen === 1 ? 'company' : 'companies'} for ${domain}, none listing it as the website.` : `ZoomInfo has no company for ${domain}.` };
    const token = await accessToken();
    let size = 100;
    const first = await fetchPage(token, company.id, size, 1, options.department, options.signal).catch((error) => {
      // Fall back to the documented default page size if the larger one is refused.
      if (error instanceof ProviderError && ['http_400', 'http_422'].includes(error.code)) return fetchPage(token, company.id, (size = 25), 1, options.department, options.signal);
      throw error;
    });
    const total = first.total;
    let filter = options.department;
    let pages: Page[] = [first];
    if (!filter && total && total > limit) {
      // Too many people to read in full. Narrow to leadership and engineering: the departments this page
      // names that look relevant, plus the two ZoomInfo names every engineering org chart uses.
      const seen = first.rows.map((row) => row?.attributes?.department).filter((name) => typeof name === 'string' && ENGINEERING.test(name));
      const narrowed = [...new Set([...seen, ...CORE_DEPARTMENTS])].join(',');
      const page = await fetchPage(token, company.id, size, 1, narrowed, options.signal).catch((error) => {
        if (error instanceof ProviderError) return null;
        throw error;
      });
      // If the filter is refused or matches no one, keep the unfiltered rows already read.
      if (page?.rows.length) {
        filter = narrowed;
        pages = [page];
      }
    }
    const scoped = pages[0];
    const reported = scoped.total ?? scoped.rows.length;
    // Rows are kept by id. A page can repeat a person or return one with no name, so progress is counted
    // in people actually kept, never in rows read.
    const byId = new Map<string, OrgRow>();
    const stats = { pages: 0, returned: 0, repeated: 0, unnamed: 0 };
    const take = (page: Page) => {
      stats.pages++;
      stats.returned += page.rows.length;
      let added = 0;
      for (const item of page.rows) {
        const row = toRow(item);
        if (!row) stats.unnamed++;
        else if (byId.has(row.id)) stats.repeated++;
        else if (byId.size < limit) added += Number(Boolean(byId.set(row.id, row)));
      }
      return added;
    };
    const lastPage = Math.ceil(reported / size);
    let order = 'relevance';
    if (reported <= limit) {
      // Everyone fits, so read every page in a fixed order. Relevance order is not stable from one page to
      // the next and can repeat one person while skipping another, so pages are read by last name, and
      // then once more in reverse for anyone the first sweep missed.
      order = 'last name';
      const sweep = async (sort: string) => {
        for (let page = 1; page <= lastPage && byId.size + stats.unnamed < reported; page++) {
          const next = await fetchPage(token, company.id, size, page, filter, options.signal, sort);
          if (!next.rows.length) break;
          take(next);
        }
      };
      try {
        await sweep('lastName');
        if (byId.size + stats.unnamed < reported) await sweep('-lastName');
      } catch (error) {
        // If the sorted read is refused, fall back to the order ZoomInfo chooses.
        if (!(error instanceof ProviderError && ['http_400', 'http_422'].includes(error.code))) throw error;
        order = 'relevance';
      }
    }
    if (order === 'relevance') {
      // More people than the allowance: keep the order ZoomInfo ranks them in, most senior first.
      take(scoped);
      for (let page = 2; page <= lastPage + 1 && byId.size < Math.min(limit, reported); page++) {
        const next = await fetchPage(token, company.id, size, page, filter, options.signal);
        if (!next.rows.length) break;
        take(next);
      }
    }
    const rows = [...byId.values()];
    const fetched: Fetched = { limit, companyTotal: options.department ? undefined : total, reported, ...stats, unique: rows.length, order };
    return { status: 'available', company, rows, totalReported: reported, filter, truncated: reported > rows.length + stats.unnamed, fetched };
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    const known = error instanceof ProviderError;
    return { status: known && ['cli_missing', 'not_connected'].includes(error.code) ? 'unavailable' : 'error', detail: known ? error.message : 'ZoomInfo org chart lookup failed: ' + brief((error as Error).message) };
  }
}
