// The Org's org chart for a company: the positions it lists and, for each, the position it reports to.
// It is the one provider here that states a reporting line, so what it returns is kept exactly as given.
// Nothing in this file reads a manager from a title, an order or anything else, and nothing fills a gap.
//
// One GET per read, by the account's domain:
//   https://api.theorg.com/v1.2/companies/org-chart?domain=<domain>&section=orgChart
// The key is THE_ORG_API_KEY, sent in the X-Api-Key header from this server only. It is never logged,
// stored with the account, put in a URL or followed through a redirect to another host.
import type { OrgTreeNode } from './store.ts';

export const THE_ORG_SOURCE = 'The Org';
const API = 'https://api.theorg.com/v1.2/companies/org-chart';
// The request a tree came from, saved with it as its provenance. It carries no credential.
export const orgTreeEndpoint = (domain: string) => `${API}?${new URLSearchParams({ domain, section: 'orgChart' })}`;

// Whether this server can read The Org at all, without making a call. Names only, never the key.
export function theOrgStatus(env: NodeJS.ProcessEnv = process.env) {
  return env.THE_ORG_API_KEY?.trim() ? { ready: true, via: 'The Org’s API with THE_ORG_API_KEY' } : { ready: false, via: 'THE_ORG_API_KEY is not set' };
}

// What one response held: the rows it sent, the positions kept, and what was left out and why.
//   unnamed    positions kept with nobody named in them, so the chain through them stays as stated
//   repeated   a position sent twice, kept once
//   dropped    rows with no id, or from another section of the company's page
//   tops       positions with no manager stated
//   unlinked   positions whose stated manager is not among the positions returned. No line is drawn for them
export type OrgTreeStats = { returned: number; kept: number; unnamed: number; repeated: number; dropped: number; tops: number; unlinked: number };
export type OrgTreeResult =
  | { status: 'available'; nodes: OrgTreeNode[]; fetched: OrgTreeStats; endpoint: string; attempts: number }
  | { status: 'unavailable' | 'error'; detail: string; code: string; endpoint: string; attempts: number };

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
const brief = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 240);
const idOf = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? String(value) : text(value));

// The positions in a response, in the order they arrived. Null when the body is not an org-chart response.
// A position keeps the manager id it was given even when that manager is not in the response: the page
// draws a line only between two positions it holds, and says how many it could not draw.
export function parseOrgTree(body: unknown): { nodes: OrgTreeNode[]; fetched: OrgTreeStats } | null {
  const data: unknown = Array.isArray(body) ? body : (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return null;
  const byId = new Map<string, OrgTreeNode>();
  const stats = { returned: data.length, unnamed: 0, repeated: 0, dropped: 0 };
  for (const item of data as Record<string, unknown>[]) {
    const id = idOf(item?.id);
    // Another section of the company's page, such as its board, is not the reporting tree.
    if (!id || (text(item.section) && item.section !== 'orgChart')) stats.dropped++;
    else if (byId.has(id)) stats.repeated++;
    else {
      const name = text(item.fullName);
      if (!name) stats.unnamed++;
      byId.set(id, {
        id,
        positionId: typeof item.positionId === 'number' ? item.positionId : undefined,
        name,
        title: text(item.title) ?? '',
        managerId: idOf(item.managerId) ?? null,
        nodeType: text(item.nodeType),
      });
    }
  }
  const nodes = [...byId.values()];
  const linked = (node: OrgTreeNode) => Boolean(node.managerId && node.managerId !== node.id && byId.has(node.managerId));
  return { nodes, fetched: { ...stats, kept: nodes.length, tops: nodes.filter((node) => !node.managerId).length, unlinked: nodes.filter((node) => node.managerId && !linked(node)).length } };
}

// How a read is retried. A slow or failing answer (a timeout, a dropped connection, 408, 425, 429 or a
// 5xx) is asked again after a pause, up to `attempts` in all. Anything else is the provider's answer and
// is not asked twice: a refused key, a company it has no chart for, a request it calls malformed.
export const theOrgRetry = { attempts: 3, baseMs: 500, timeoutMs: 15_000 };
const RETRIED = new Set([408, 425, 429]);
type ReadOptions = { signal?: AbortSignal; env?: NodeJS.ProcessEnv; fetch?: typeof fetch; sleep?: (ms: number) => Promise<unknown> };

export async function fetchOrgTree(domain: string, options: ReadOptions = {}): Promise<OrgTreeResult> {
  const endpoint = orgTreeEndpoint(domain);
  const key = (options.env ?? process.env).THE_ORG_API_KEY?.trim();
  if (!key) return { status: 'unavailable', code: 'not_configured', detail: 'The Org is not set up on this server: THE_ORG_API_KEY is not set.', endpoint, attempts: 0 };
  const sleep = options.sleep ?? ((ms: number) => new Promise((done) => setTimeout(done, ms)));
  // Whatever the provider says back is shown on the account page, so the key is taken out of it first.
  const said = (value: unknown) => brief(value).split(key).join('[redacted]');
  const reasonOf = (body: any) => said(text(body?.message) ?? text(body?.error?.message) ?? text(body?.error) ?? text(body?.detail) ?? '');
  let last = '';
  for (let attempt = 1; ; attempt++) {
    let pause = theOrgRetry.baseMs * 3 ** (attempt - 1);
    try {
      const limit = AbortSignal.timeout(theOrgRetry.timeoutMs);
      // Read at call time, so a test's stand-in for fetch is the one used.
      const response = await (options.fetch ?? globalThis.fetch)(endpoint, {
        method: 'GET',
        headers: { 'X-Api-Key': key, accept: 'application/json' },
        // A redirect is not followed: the key in the header would go wherever it pointed.
        redirect: 'manual',
        signal: options.signal ? AbortSignal.any([options.signal, limit]) : limit,
      });
      const body: unknown = await response.json().catch(() => null);
      const { status } = response;
      if (response.ok) {
        const parsed = parseOrgTree(body);
        if (!parsed) return { status: 'error', code: 'bad_response', detail: 'The Org answered without the list of positions an org-chart response carries.', endpoint, attempts: attempt };
        if (!parsed.nodes.length) return { status: 'unavailable', code: 'empty', detail: `The Org returned an org chart with no positions for ${domain}.`, endpoint, attempts: attempt };
        return { status: 'available', ...parsed, endpoint, attempts: attempt };
      }
      const reason = reasonOf(body);
      const answer = `${status}${reason ? ': ' + reason.replace(/\.$/, '') : ''}`;
      if (status === 404) return { status: 'unavailable', code: 'no_chart', detail: `The Org has no org chart for ${domain} (its API answered ${answer}).`, endpoint, attempts: attempt };
      if (status === 401 || status === 403) return { status: 'error', code: 'not_permitted', detail: `The Org refused this server’s key (${answer}). Check THE_ORG_API_KEY.`, endpoint, attempts: attempt };
      if (status === 402) return { status: 'error', code: 'credits', detail: `The Org would not serve the org chart on this plan or balance (${answer}).`, endpoint, attempts: attempt };
      if (status >= 300 && status < 400) return { status: 'error', code: 'redirected', detail: `The Org answered with a redirect (${status}), which this server does not follow with its key.`, endpoint, attempts: attempt };
      if (!RETRIED.has(status) && status < 500) return { status: 'error', code: 'http_' + status, detail: `The Org’s org-chart request returned ${answer}.`, endpoint, attempts: attempt };
      last = `The Org’s org-chart request returned ${answer}`;
      // A provider that says when to come back is taken at its word, up to five seconds.
      const after = Number(response.headers.get('retry-after'));
      if (Number.isFinite(after) && after > 0) pause = Math.max(pause, Math.min(5000, after * 1000));
    } catch (error) {
      // The run itself was stopped. That is not the provider failing, and nothing is retried.
      if (options.signal?.aborted) throw error;
      last = (error as Error)?.name === 'TimeoutError' ? `The Org did not answer within ${Math.round(theOrgRetry.timeoutMs / 1000)} seconds` : 'The Org could not be reached: ' + said((error as Error)?.message ?? error).replace(/\.$/, '');
    }
    if (attempt >= theOrgRetry.attempts) return { status: 'error', code: 'unreachable', detail: `${last}, after ${attempt} ${attempt === 1 ? 'attempt' : 'attempts'}.`, endpoint, attempts: attempt };
    await sleep(pause);
  }
}
