// Reads researched accounts from the store the agent writes. Server only: pages import this, client components never do.
// The document shapes are defined in apps/agent/lib/store.ts. This side only reads them.
import { existsSync, readFileSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { normalizeDomain } from './domain.ts';

export const SCHEMA = 1;
export type Field = { status: 'pending' | 'found' | 'missing' | 'error' | 'skipped'; value?: string; source?: string; validated?: boolean; validation?: string; lineType?: string; detail?: string; checkedAt?: string };
export type Photo = { status: Field['status']; file?: string; type?: string; source?: string; detail?: string; tried?: string[]; checkedAt?: string };
export type LivePerson = {
  key: string;
  name: string;
  firstName: string;
  lastName: string;
  title: string;
  linkedinUrl?: string;
  location?: string;
  source: string;
  confidence?: string;
  needsReview?: boolean;
  foundBy: string[];
  evidence: { role: string[]; company: string[]; identity: string[] };
  observedAt: string;
  publishedAt?: string;
  buyingRole?: { label: string; basis: 'title' | 'evidence'; rationale: string };
  relevance?: string;
  team?: string;
  email: Field;
  phone: Field;
  // A portrait the agent saved after checking it belongs to this person.
  photo?: Photo;
  org?: { department?: string; jobFunction?: string; tier?: number; subTier?: number; lastUpdated?: string; source: string };
};
// What a people list says about a person working at the company now (see apps/agent/lib/store.ts).
//   current      on the staff: the position here is the person's main one
//   affiliated   holds a current position here while their main one is elsewhere: an investor, a board member, an adviser
//   unconfirmed  matched by the index, with no position returned to confirm it
export type Employment = { status: 'current' | 'affiliated' | 'unconfirmed'; detail: string; positionTitle?: string; since?: string; function?: string; seniority?: string; employmentType?: string; currentEmployers?: number };
export type OrgRow = { id: string; name: string; firstName: string; lastName: string; title: string; department: string; jobFunction?: string; tier?: number; subTier?: number; lastUpdated?: string; personKey?: string; photo?: Photo; linkedinUrl?: string; location?: string; employment?: Employment };
// One position on the reporting tree The Org returned, and the tree with where it came from (see
// apps/agent/lib/store.ts). `managerId` is the provider's own statement of who the position reports to.
// `personKey` and `rowId` are the agent's join to a person and a roster row with the same whole name.
export type OrgTreeNode = { id: string; positionId?: number; name?: string; title: string; managerId: string | null; nodeType?: string; personKey?: string; rowId?: string };
export type OrgTree = {
  status: 'not_run' | 'pending' | 'available' | 'unavailable' | 'error';
  provider: 'theorg';
  source: string;
  endpoint?: string;
  // "file": seeded from a saved response of the provider's request, named in `file`, without a new call.
  origin?: 'api' | 'file';
  file?: string;
  // When the positions shown were read from the provider, and when a read was last tried.
  checkedAt?: string;
  triedAt?: string;
  seededAt?: string;
  detail?: string;
  attempts?: number;
  fetched?: { returned: number; kept: number; unnamed: number; repeated: number; dropped: number; tops: number; unlinked: number };
  nodes: OrgTreeNode[];
};
export type Step = { at: string; label: string; status: 'running' | 'done' | 'failed' | 'skipped'; detail?: string; source?: string };
// What the signals research found in public sources (see apps/agent/lib/store.ts). Every source was read
// by the agent's server and holds the passage quoted from it. `relation` is how the source stands to the
// company, `date` is what the source itself states (a year, a month or a day) and is absent when it
// states none, and `readAt` is when it was read.
export type SignalSource = {
  url: string;
  canonical: string;
  title?: string;
  publisher: string;
  date?: string;
  passage: string;
  author?: { name: string; role?: string; key?: string };
  relation: string;
  supports: string;
  readAt: string;
};
export type SignalPerson = { name: string; key?: string };
// `state` is "resolved" once a source says the work is finished or decided, and `usefulDays` is how long
// after its source the research judged the finding worth raising. `currentUntil` is the moment the agent
// worked out from those, when it saved the finding, at which it stops being one a rep can raise as it is.
// All three are absent on older records.
export type Finding = { id: string; title: string; summary: string; unknown?: string; kind: string; strength: 'strong' | 'moderate' | 'weak'; date?: string; state?: 'open' | 'resolved'; usefulDays?: number; currentUntil?: string; people: SignalPerson[]; team?: string; sources: SignalSource[]; recordedAt: string; confirmedAt: string; runId: string };
// One tool at one team. `adoption` is as far as its sources go: in_use, pilot, evaluating, mentioned, reported or declined.
// `scope` is "personal" on one named person's own use of a tool, which says nothing about a team: such a
// record names that one person, rests on their own words and has no team. It is absent on a record at a team.
export type AgenticTool = { productSite?: { domain: string; url: string; passage: string }; id: string; name: string; vendor?: string; category: string; scope?: string; team: string; adoption: string; use: string; people: SignalPerson[]; questions: string[]; sources: SignalSource[]; recordedAt: string; confirmedAt: string; runId: string };
// One post a published person wrote about their own work, kept for their page. The agent keeps it only as
// that person's own words (apps/agent/lib/signals.ts). It is neither a finding nor a tool.
export type PersonPost = { id: string; person: { name: string; key: string }; source: SignalSource; recordedAt: string; confirmedAt: string; runId: string };
// What a provider returned for one public item in the latest run that searched: the item's own address,
// its own words, and the author and day the provider gave (apps/agent/lib/store.ts). The server writes
// one from the provider's response, never from anything a model wrote, and takes one out again when the
// post turns out to be on another account. The page reads them for account search and nothing else: the
// posts a search of X returned (xPosts in lib/live-model.ts, `provider` is "X" on those), and the job
// posts and the LinkedIn posts and comments a search of Crustdata's index returned, as sources with no
// author (lib/source-receipts.ts).
export type SourceReceipt = { url: string; canonical: string; provider: string; kind?: string; text: string; author?: { name: string; role?: string }; date?: string; at: string; runId: string };
// `retired` are findings the research took off the page and kept, with why. None is drawn. They are read
// for one thing: a recommendation written from one is no longer shown (retiredSupport in lib/finding-end.ts).
export type Signals = { status: 'pending' | 'available' | 'error'; runId: string; startedAt: string; finishedAt?: string; detail?: string; findings: Finding[]; retired?: { id: string }[]; tools: AgenticTool[]; posts?: PersonPost[]; receipts?: SourceReceipt[]; top?: string; stopReason?: string };
// Who to write to and what about, as the account agent put it together. `findings` are the ones it rests on.
// `whyNowBasis` is the one source the reason was recorded on, and `until` the moment that basis runs to:
// `days` after the source's date, a number chosen for that reason, or the end of the `event` it states.
// `ranking` is the comparison it was recorded with (apps/agent/lib/store.ts). Only two things are read of it
// here, by the rule the agent reads them by (lib/finding-end.ts): that it is there, which makes this
// person the account's first contact, and `lead`, the finding it was recorded to lead with. Absent on a
// record saved before the lead finding and the first contact were one decision.
// `posts` are posts the recommended person wrote that explain it. The agent saves each whole from its own
// verified copy when it records the recommendation: the address, the day, the words and whose they are.
// The page draws a linked post from here and from no list of posts, and only while it stands as that
// person's (lib/x-authorship.ts). Absent on a recommendation that links none, as every one saved before did.
export type OutreachPost = { url: string; canonical: string; date: string; passage: string; author: { name: string; key: string } };
export type Outreach = { person: string; message: string; whyNow?: string; whyNowBasis?: { finding: string; url: string; passage: string; date?: string; days?: number; event?: string; until: string }; findings: string[]; posts?: OutreachPost[]; at: string; runId: string; ranking?: { lead?: string } };
export function savedOptions(account: LiveAccount): Outreach[] {
  return (Array.isArray(account.additionalOutreach) ? account.additionalOutreach : []).filter((entry) => typeof entry?.person === 'string' && typeof entry.message === 'string');
}
export type LiveAccount = {
  schema: number;
  domain: string;
  createdAt: string;
  updatedAt: string;
  identity: { status: 'pending' | 'resolved' | 'unresolved' | 'error'; source: string; checkedAt?: string; detail?: string; name?: string; description?: string; summary?: string; descriptionSource?: string; describedAt?: string; linkedinUrl?: string; industry?: string; headcount?: number; hq?: string; hqCountry?: string; foundedYear?: number; totalFundingUsd?: number; fundingStage?: string; lastFundingDate?: string };
  // `tried` lists the contact fields this run has started a lookup for, as "<person key>:<field>".
  run: { id: string; kind: 'first' | 'refresh'; status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'; mode: 'agent' | 'scripted'; model: string; sessionId?: string; startedAt: string; updatedAt: string; finishedAt?: string; error?: string; summary?: string; steps: Step[]; tried?: string[] };
  history: { id: string; kind: string; status: string; mode: string; model: string; startedAt: string; finishedAt?: string; error?: string }[];
  people: Record<string, LivePerson>;
  // `semantic` is present on a search of profiles by responsibility, which asks for no roles: the sentence
  // searched and the profiles it returned. Only their number is read here.
  searches: { at: string; question: string; roles: string[]; found: number; newPeople: number; missReason?: string; error?: string; semantic?: { query: string; leads?: unknown[] } }[];
  orgChart: {
    status: 'not_run' | 'pending' | 'available' | 'unavailable' | 'error';
    source: string;
    // "deepline" is a plain list of people with titles: no department, no tier. Absent means ZoomInfo.
    provider?: 'zoominfo' | 'deepline';
    checkedAt?: string;
    detail?: string;
    company?: { id: string; name: string; website: string };
    totalReported?: number;
    filter?: string;
    truncated?: boolean;
    // What the latest read returned: the allowance, ZoomInfo's totals, and the people actually kept.
    fetched?: { limit: number; companyTotal?: number; reported?: number; pages: number; returned: number; unique: number; repeated: number; unnamed: number; order: string };
    rows: OrgRow[];
    // The photo pass over the rows. It runs on after the research run, a batch at a time.
    photos?: { status: 'running' | 'paused' | 'done'; updatedAt: string; error?: string };
    // Reserved for edges between rows. Nothing writes them, and the pages draw none from here.
    reportingLines: unknown[];
  };
  // The reporting tree a provider states, saved beside the roster. Absent on a record no run read one for.
  orgTree?: OrgTree;
  recommendation?: { person: string; rationale: string; basis: 'agent' | 'scripted'; at: string };
  coverage: { role: string; status: 'covered' | 'searched' | 'waiting' | 'limited'; people: string[]; note: string }[];
  gaps: { at: string; question: string; reason: string }[];
  stopReason?: string;
  // Absent on a record no run researched public signals for: every record saved before that research
  // existed, and every scripted pass. The pages then say they are not collected.
  signals?: Signals;
  outreach?: Outreach;
  // Suggestions beside the recommended one, each for somebody else, in the same shape and read by the
  // same rules, the strongest first. `outreach` stays the primary. The overview shows it and then these,
  // one at a time and five in all at the most. Absent on a record that keeps none.
  additionalOutreach?: Outreach[];
  // The X handles the agent holds for the account, each with the evidence it was saved on. Only what the
  // authorship rule reads is described here (lib/x-authorship.ts): the page shows none of them, and reads
  // them to tell which saved findings rest on a handle that only a provider's profile ties to a person.
  // A handle a profile lookup tied to a person is saved with what the tie was (`name`, `handle`, `match`),
  // and with `withdrawn` once a later answer no longer makes it. The rule holds all of it to the person
  // as this record has them.
  x?: { handles?: { handle?: string; owner?: string; person?: string; evidence?: { kind?: string; anchor?: string; person?: string; linkedinUrl?: string; name?: string; handle?: string; match?: unknown; withdrawn?: unknown } }[] };
  // Set by this reader, never stored: the record came from the snapshot bundled with the app, not the live store.
  bundled?: true;
};

// ---------------------------------------------------------------- Store
// Only a local workspace looks for the repository around it. The ignore comments keep the build from
// packaging the whole project with the server because of this walk: a hosted copy never runs it.
function repositoryRoot(from = process.cwd()) {
  for (let dir = resolve(/*turbopackIgnore: true*/ from); ; dir = dirname(dir)) {
    if (existsSync(join(/*turbopackIgnore: true*/ dir, 'apps', 'web', 'package.json'))) return dir;
    if (dirname(dir) === dir) return resolve(/*turbopackIgnore: true*/ from);
  }
}
// Where this copy of the app reads accounts from.
//   files     a local workspace: the folder the agent beside it writes
//   blob      a deployed copy with the hosted store connected: the private Vercel Blob store the hosted
//             agent writes. Research and refresh work, and the page fills in as the agent saves.
//   snapshot  a deployed copy with no store: the accounts bundled in apps/web/hosted-accounts, read-only
// Vercel sets VERCEL. GTM_HOSTED_SNAPSHOT=1 turns the read-only mode on anywhere, to try it locally, and
// ACCOUNT_STORE=blob points a local copy at the hosted records.
export type StoreMode = 'files' | 'blob' | 'snapshot';
export const deployed = () => Boolean(process.env.VERCEL);
export function storeMode(): StoreMode {
  if (process.env.GTM_HOSTED_SNAPSHOT) return 'snapshot';
  const wanted = process.env.ACCOUNT_STORE;
  if (wanted === 'blob' || (deployed() && wanted !== 'files')) return process.env.BLOB_READ_WRITE_TOKEN || wanted === 'blob' ? 'blob' : 'snapshot';
  return 'files';
}
// A read-only copy: nothing is researched or refreshed here, and a record saved mid-run reads as settled.
export const hosted = () => storeMode() === 'snapshot';
// The snapshot has the store's own layout: <domain>.json, and photos/<domain>/<file> for the portraits
// those records name. next.config.ts traces the folder into every server route.
export const HOSTED_DIR = 'hosted-accounts';
const bundledDir = () => join(process.cwd(), HOSTED_DIR);
export const storeDir = () =>
  hosted()
    ? bundledDir()
    : process.env.ACCOUNT_STORE_DIR
      ? resolve(/*turbopackIgnore: true*/ process.env.ACCOUNT_STORE_DIR)
      : join(/*turbopackIgnore: true*/ repositoryRoot(), 'work', 'accounts');
export const HOSTED_NOTE = 'This hosted copy shows saved research. New research and refresh run from a local workspace.';
export const BUNDLED_NOTE = 'This account is a saved snapshot bundled with the app. Copy it to the hosted store with “npm run seed:hosted” before refreshing it here, so the saved record is kept.';
// What the entry form does on a read-only copy: open the saved account, or say plainly that there is none.
export async function openSaved(input: unknown): Promise<{ ok: true; href: string } | { ok: false; error: string }> {
  const domain = normalizeDomain(input);
  if (!domain) return { ok: false, error: 'Enter a company domain, such as vercel.com.' };
  if (await readLive(domain)) return { ok: true, href: liveBase(domain) };
  return { ok: false, error: `${domain} has no saved research here. ${HOSTED_NOTE}` };
}

// ---------------------------------------------------------------- The research agent
// AGENT_URL, then this deployment's own address (the agent is a service of the same Vercel project, under
// /eve/v1), then the address a running `eve dev` recorded for the agent beside this app, then the port
// `npm run dev` uses.
export function agentUrl() {
  let url = process.env.AGENT_URL;
  if (!url && deployed() && process.env.VERCEL_URL) url = 'https://' + process.env.VERCEL_URL;
  if (!url) {
    try {
      url = JSON.parse(readFileSync(join(/*turbopackIgnore: true*/ repositoryRoot(), 'apps', 'agent', '.eve', 'dev-server-state.v1.json'), 'utf8')).url;
    } catch {
      /* No dev server has run for the agent. */
    }
  }
  return (typeof url === 'string' && url ? url : 'http://127.0.0.1:4317').replace(/\/$/, '');
}
// The agent's research routes start paid lookups, so on a deployment they accept one caller: this
// project's own server code, proved by the project's OIDC token. The token is minted by Vercel for each
// request and never reaches the browser. A deployment behind Deployment Protection also needs the
// project's automation bypass secret for one service to reach the other.
export async function agentHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (!deployed()) return headers;
  const token = await projectToken();
  // Without one the agent answers 401 and the caller reports it.
  if (token) headers.authorization = 'Bearer ' + token;
  if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) headers['x-vercel-protection-bypass'] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  return headers;
}
// Vercel hands every function invocation the project's token. The helper reads it from the invocation,
// and the request header is the same token by the other door.
async function projectToken(): Promise<string | null> {
  try {
    const { getVercelOidcToken } = await import('@vercel/oidc');
    const token = await getVercelOidcToken();
    if (token) return token;
  } catch {
    /* Try the request's own header. */
  }
  try {
    const { headers } = await import('next/headers');
    return (await headers()).get('x-vercel-oidc-token');
  } catch {
    return null;
  }
}
export type AgentReply = { status: number; body: any | null };
// One call to the agent. Null when it could not be reached at all.
export async function askAgent(path: string, init: { method?: 'GET' | 'POST'; body?: unknown; timeoutMs?: number } = {}): Promise<AgentReply | null> {
  try {
    const response = await fetch(agentUrl() + path, {
      method: init.method ?? 'GET',
      headers: await agentHeaders(),
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(init.timeoutMs ?? 30_000),
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  } catch {
    return null;
  }
}
// Why the agent did not do what was asked, in words the person at the page can act on.
export function agentProblem(reply: AgentReply | null) {
  if (!reply) return deployed() ? 'The research service is not answering. Check that the agent service deployed with this app.' : `The research agent is not answering at ${agentUrl()}. Start it with “npm run dev” in the repository root, then try again.`;
  if (typeof reply.body?.error === 'string') return reply.body.error as string;
  // Deployment Protection answers with its own sign-in page, which is not the agent's JSON.
  if (deployed() && [301, 302, 307, 308, 401, 403].includes(reply.status))
    return `The research service refused this app’s request (${reply.status}). With Deployment Protection on, enable Protection Bypass for Automation for the project so VERCEL_AUTOMATION_BYPASS_SECRET is set, then redeploy.`;
  return `The research agent returned ${reply.status}.`;
}

// ---------------------------------------------------------------- Hosted store
// The few Blob reads this app makes. Tests replace them with an in-memory stand-in.
export type BlobReader = { text(path: string): Promise<string | null>; bytes(path: string): Promise<Buffer | null>; list(prefix: string): Promise<string[]> };
let injected: BlobReader | null = null;
export const setBlobReader = (reader: BlobReader | null) => void (injected = reader);
let real: Promise<BlobReader> | null = null;
function blobReader(): Promise<BlobReader> {
  if (injected) return Promise.resolve(injected);
  return (real ??= (async () => {
    const token = process.env.BLOB_READ_WRITE_TOKEN;
    if (!token) throw new Error('BLOB_READ_WRITE_TOKEN is not set.');
    const blob = await import('@vercel/blob');
    const access = 'private' as const;
    return {
      // Records change while research runs, so they are read from origin and never from the CDN.
      async text(path) {
        const found = await blob.get(path, { access, token, useCache: false });
        return found?.statusCode === 200 ? await new Response(found.stream).text() : null;
      },
      async bytes(path) {
        const found = await blob.get(path, { access, token });
        return found?.statusCode === 200 ? Buffer.from(await new Response(found.stream).arrayBuffer()) : null;
      },
      async list(prefix) {
        const paths: string[] = [];
        for (let cursor: string | undefined; ; ) {
          const page = await blob.list({ prefix, token, cursor, limit: 1000 });
          paths.push(...page.blobs.map((entry) => entry.pathname));
          if (!page.hasMore || !page.cursor) return paths;
          cursor = page.cursor;
        }
      },
    };
  })());
}
// The same prefix the agent writes under.
const blobPrefix = () => (process.env.ACCOUNT_STORE_PREFIX || 'accounts').replace(/^\/+|\/+$/g, '');

// The rule for a typed domain lives in lib/domain.ts, where the entry form in the browser can use it too.
export { normalizeDomain };
const parse =(text: string | null) => {
  if (!text) return null;
  try {
    const account = JSON.parse(text) as LiveAccount;
    return account.schema === SCHEMA ? account : null;
  } catch {
    // Caught between the agent's write and rename. The next poll reads it.
    return null;
  }
};
const fromFile = (dir: string, domain: string) => readFile(join(dir, domain + '.json'), 'utf8').then(parse, () => null);
export async function readLive(domain: string): Promise<LiveAccount | null> {
  if (normalizeDomain(domain) !== domain) return null;
  if (storeMode() !== 'blob') return fromFile(storeDir(), domain);
  const live = parse(await (await blobReader()).text(`${blobPrefix()}/${domain}.json`));
  if (live) return live;
  // Not in the live store yet. A record bundled with the app is still shown, marked as the snapshot it is.
  const bundled = await fromFile(bundledDir(), domain);
  return bundled ? { ...bundled, bundled: true } : null;
}
const jsonNames = (names: string[]) => names.filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -5));
export async function listLive(): Promise<LiveAccount[]> {
  let domains: string[];
  if (storeMode() === 'blob') {
    const prefix = blobPrefix() + '/';
    const stored = (await (await blobReader()).list(prefix)).map((path) => path.slice(prefix.length)).filter((name) => !name.includes('/'));
    domains = [...new Set([...jsonNames(stored), ...jsonNames(await readdir(bundledDir()).catch(() => [] as string[]))])];
  } else domains = jsonNames(await readdir(storeDir()).catch(() => [] as string[]));
  const accounts = await Promise.all(domains.map((domain) => readLive(domain)));
  return accounts.filter((account): account is LiveAccount => Boolean(account)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

// ---------------------------------------------------------------- Outreach drafts
// The drafts the agent saved for an account, as it wrote them: outreach/<domain>.json beside the account
// records, in the same store (apps/agent/lib/outreach.ts). This side only reads the document, and
// lib/outreach.ts says what the page shows of it. `bundled` is for a record that came from the snapshot
// bundled with the app, whose drafts are the ones bundled beside it. Null when none is saved. A store that
// cannot be read throws, so a failed read is never taken for an account with no draft.
export async function readOutreachText(domain: string, bundled = false): Promise<string | null> {
  if (normalizeDomain(domain) !== domain) return null;
  if (storeMode() === 'blob' && !bundled) return (await blobReader()).text(`${blobPrefix()}/outreach/${domain}.json`);
  try {
    return await readFile(join(bundled ? bundledDir() : storeDir(), 'outreach', domain + '.json'), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

// ---------------------------------------------------------------- Portraits
const PHOTO_FILE = /^[a-z0-9-]+\.(jpg|png|webp)$/;
const photoTypes: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const stem = (file: string) => file.slice(0, file.lastIndexOf('.'));
// The image files an account's record names, for a published person or an org chart row.
const namedPhotos = (account: LiveAccount) =>
  new Map(
    [...Object.values(account.people).filter((person) => person.publishedAt).map((person) => person.photo), ...account.orgChart.rows.map((row) => row.photo)]
      .filter((photo): photo is Photo & { file: string } => Boolean(photo?.status === 'found' && photo.file && PHOTO_FILE.test(photo.file)))
      .map((photo) => [stem(photo.file), photo.file]),
  );
// An org chart page asks for hundreds of portraits at once. In the hosted store each check would read the
// whole record again, so what the record names is remembered for a moment. A name it does not know yet
// (a portrait saved since) is checked against a fresh read before it is refused.
const remembered = new Map<string, { at: number; bundled: boolean; files: Map<string, string> }>();
async function photoIndex(domain: string, key: string) {
  const fresh = async () => {
    const account = await readLive(domain);
    if (!account) return null;
    const entry = { at: Date.now(), bundled: Boolean(account.bundled), files: namedPhotos(account) };
    if (storeMode() === 'blob') remembered.set(domain, entry);
    return entry;
  };
  const known = storeMode() === 'blob' ? remembered.get(domain) : undefined;
  if (known && Date.now() - known.at < 30_000 && (known.files.has(key) || Date.now() - known.at < 2_000)) return known;
  return fresh();
}
// A saved image by its file name without the extension, or null. Only a file that the account's own
// record names for a published person or an org chart row is ever read.
export async function readPhoto(domain: string, key: string): Promise<{ bytes: Buffer; type: string } | null> {
  if (normalizeDomain(domain) !== domain) return null;
  const index = await photoIndex(domain, key);
  const file = index?.files.get(key);
  if (!index || !file) return null;
  const type = photoTypes[file.split('.').at(-1)!];
  try {
    if (storeMode() === 'blob' && !index.bundled) {
      const bytes = await (await blobReader()).bytes(`${blobPrefix()}/photos/${domain}/${file}`);
      return bytes ? { bytes, type } : null;
    }
    return { bytes: await readFile(join(index.bundled ? bundledDir() : storeDir(), 'photos', domain, file)), type };
  } catch {
    return null;
  }
}
// The address of a saved portrait on this server, or null when there is none and initials are shown.
export const photoSrc = (account: LiveAccount, photo?: Photo | null) =>
  photo?.status === 'found' && photo.file && PHOTO_FILE.test(photo.file) ? `${liveBase(account.domain)}/photo/${stem(photo.file)}?v=${(photo.checkedAt ?? '').replace(/\D/g, '').slice(0, 14)}` : null;
// A published person's own portrait first, then the one saved for their org chart row.
export const portraitOf = (person?: LivePerson | null, row?: OrgRow | null) => (person?.photo?.status === 'found' ? person.photo : row?.photo?.status === 'found' ? row.photo : (person?.photo ?? row?.photo));
// The chart's totals in plain words: how many people are shown, out of how many ZoomInfo lists in the
// departments read, and how many it lists at the company in all.
export function chartScope(account: LiveAccount) {
  const chart = account.orgChart;
  // A people list has no total: the index says only whether it had more than it was asked for.
  if (chart.provider === 'deepline') return plural(chart.rows.length, 'person', 'people') + (chart.truncated ? ', and the index may list more' : '');
  const reported = chart.fetched?.reported ?? chart.totalReported;
  const departments = chart.filter?.split(/,\s*/).join(', ');
  const shown = reported && reported !== chart.rows.length ? `${chart.rows.length} of ${reported} people` : plural(chart.rows.length, 'person', 'people');
  const company = chart.fetched?.companyTotal && chart.fetched.companyTotal !== reported ? ` (${chart.fetched.companyTotal} at the company)` : '';
  return `${shown}${departments ? ' in ' + departments : ''}${company}`;
}
// How far the photo pass over the org chart has got. A pass that last wrote minutes ago has stopped.
// The agent marks a running pass alive at least every 30 seconds, so three minutes of silence means it stopped.
export function orgPhotos(account: LiveAccount, nowMs = Date.now()) {
  const rows = account.orgChart.rows;
  const state = account.orgChart.photos;
  // Nothing runs on a read-only copy or for a bundled snapshot, whatever state it was saved in.
  const running = !hosted() && !account.bundled && state?.status === 'running' && nowMs - Date.parse(state.updatedAt) < 3 * 60_000;
  return { total: rows.length, found: rows.filter((row) => row.photo?.status === 'found').length, waiting: rows.filter((row) => !row.photo?.checkedAt).length, running };
}

// ---------------------------------------------------------------- Addresses
export const liveBase = (domain: string) => '/accounts/' + domain;
export function liveTo(domain: string, section = '', key?: string | null, query: Record<string, string | undefined> = {}) {
  const q = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) if (value) q.set(name, value);
  return liveBase(domain) + (section ? '/' + section : '') + (key ? '/' + encodeURIComponent(key) : '') + (q.size ? '?' + q : '');
}

// ---------------------------------------------------------------- People
const roleOrder = ['Champion', 'Owner', 'Evaluator', 'Possible evaluator', 'Sponsor', 'Possible sponsor', 'Approver', 'Practitioner', 'Security', 'Procurement', 'Contact'];
// The name a page shows for a buying role. The record keeps the label the research gave, such as
// "Possible evaluator" for a role with only a job title behind it, and its basis. A page names the role
// alone, and tells the two apart by the pill: grey for a role with a title behind it, dark for one with a
// cited source. Nothing here changes the basis, so a role is never drawn as sourced when it is not.
export const roleName = (label?: string) => {
  const name = (label ?? '').replace(/^possible\s+/i, '');
  return name.charAt(0).toUpperCase() + name.slice(1);
};
const rank = (person: LivePerson) => {
  const at = roleOrder.indexOf(person.buyingRole?.label ?? '');
  return at < 0 ? roleOrder.length : at;
};
// Published people, the recommended first contact leading, then by buying role.
// `first` is who leads the list: the first contact the buying-group pass named, unless the caller hands in
// the person of a recommendation that now answers that (firstContactOf in lib/live-model.ts).
export function buyingGroup(account: LiveAccount, first: string | undefined = account.recommendation?.person) {
  return Object.values(account.people)
    .filter((person) => person.publishedAt)
    .sort((a, b) => Number(b.key === first) - Number(a.key === first) || rank(a) - rank(b) || a.name.localeCompare(b.name));
}
// Research in progress. A read-only copy has no agent, so a snapshot taken mid-run reads as settled.
// A run still marked open that has saved nothing for twenty minutes has stopped: every lookup that settles
// writes to the record, so the agent would let a refresh replace it, and the page stops waiting for it.
export const STALLED_MS = 20 * 60_000;
const open = (account: LiveAccount) => account.run.status === 'running' || account.run.status === 'queued';
export const isStalled = (account: LiveAccount, nowMs = Date.now()) => open(account) && nowMs - Date.parse(account.run.updatedAt) >= STALLED_MS;
export const isActive = (account: LiveAccount, nowMs = Date.now()) => !hosted() && !account.bundled && open(account) && !isStalled(account, nowMs);
// What a rendered page was built from, as one comparable value, and whether anything is still writing.
// The page keeps the version it was rendered with and asks for the current one: when they differ, the
// record has moved on (a run started elsewhere, a refresh, photos arriving) and the page reads it again.
export function liveState(account: LiveAccount, nowMs = Date.now()) {
  const photos = account.orgChart.photos;
  const active = isActive(account, nowMs) || orgPhotos(account, nowMs).running;
  return { version: [account.updatedAt, account.run.id, account.run.status, photos?.status ?? '', active ? 'active' : isStalled(account, nowMs) ? 'stalled' : 'idle'].join('|'), active };
}
// A field still marked pending after the run ended was never looked up.
export const fieldState = (account: LiveAccount, field: Field): Field['status'] => (field.status === 'pending' && !isActive(account) ? 'skipped' : field.status);
// A contact lookup the open run has started and not yet settled. The agent lists a field in `run.tried`
// just before it asks the provider, and stamps the field with the time its answer is saved. So a field
// listed for this run that carries no stamp from it is being looked up now. Nothing else is: a field still
// marked pending is waiting its turn and may never get one, and a field an earlier run settled keeps that
// outcome until this run reaches it.
export function lookingUp(account: LiveAccount, key: string, name: 'email' | 'phone', nowMs = Date.now()) {
  const field = account.people[key]?.[name];
  if (!field || !isActive(account, nowMs) || !account.run.tried?.includes(key + ':' + name)) return false;
  return !(field.checkedAt && field.checkedAt >= account.run.startedAt);
}
export function contactProgress(account: LiveAccount) {
  const fields = buyingGroup(account).flatMap((person) => [person.email, person.phone]);
  return { total: fields.length, found: fields.filter((f) => f.status === 'found').length, pending: isActive(account) ? fields.filter((f) => f.status === 'pending').length : 0 };
}
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
export const displayName = (account: LiveAccount) => account.identity.name || account.domain;

// ---------------------------------------------------------------- Org chart
const departmentOrder = [/c-suite|executive/i, /engineer|technical|technology/i, /\bit\b|information/i, /product/i, /operations/i];
const departmentRank = (name: string) => {
  const at = departmentOrder.findIndex((pattern) => pattern.test(name));
  return at < 0 ? departmentOrder.length : at;
};
// ZoomInfo ranks tiers from 1. It returns 0 for a person it has not placed, which is no tier at all.
export const tierOf = (placement: { tier?: number }) => (placement.tier && placement.tier > 0 ? placement.tier : null);
export const tierLabel = (placement: { tier?: number; subTier?: number }) => (tierOf(placement) == null ? '' : 'Tier ' + placement.tier + (placement.subTier ? '.' + placement.subTier : ''));
export type Department = { name: string; rows: OrgRow[]; tiers: { tier: number | null; rows: OrgRow[] }[]; inGroup: number };
// Rows grouped by department and tier. Tiers rank people within a department and say nothing about who reports to whom.
export function departments(account: LiveAccount): Department[] {
  const published = new Set(buyingGroup(account).map((person) => person.key));
  const byName = new Map<string, OrgRow[]>();
  for (const row of account.orgChart.rows) byName.set(row.department || 'No department listed', [...(byName.get(row.department || 'No department listed') ?? []), row]);
  return [...byName.entries()]
    .map(([name, rows]) => {
      const sorted = [...rows].sort((a, b) => (tierOf(a) ?? 99) - (tierOf(b) ?? 99) || (a.subTier ?? 99) - (b.subTier ?? 99) || a.name.localeCompare(b.name));
      const tiers: Department['tiers'] = [];
      for (const row of sorted) {
        const tier = tierOf(row);
        if (tiers.at(-1)?.tier !== tier) tiers.push({ tier, rows: [] });
        tiers.at(-1)!.rows.push(row);
      }
      return { name, rows: sorted, tiers, inGroup: sorted.filter((row) => row.personKey && published.has(row.personKey)).length };
    })
    .sort((a, b) => departmentRank(a.name) - departmentRank(b.name) || b.inGroup - a.inGroup || b.rows.length - a.rows.length || a.name.localeCompare(b.name));
}
// With no provider tiers, people can only be grouped by what their title says. This is a reading aid, not a hierarchy.
const titleBands: [RegExp, string][] = [
  [/\b(chief|cto|cio|cpo|ceo|coo|founder|president)\b/i, 'Executive titles'],
  [/\b(s?vp|evp|vice president)\b/i, 'Vice president titles'],
  [/\b(head|director)\b/i, 'Head and director titles'],
  [/\b(manager|lead)\b/i, 'Manager and lead titles'],
];
// The same reading aid for the rows of a people list, which arrive with a title and nothing else.
export function rowTitleGroups(rows: OrgRow[]) {
  const labels = [...titleBands.map(([, label]) => label), 'Other titles'];
  const band = (title: string) => titleBands.find(([pattern]) => pattern.test(title))?.[1] ?? labels.at(-1)!;
  return labels.map((label) => ({ label, rows: rows.filter((row) => band(row.title) === label).sort((a, b) => a.name.localeCompare(b.name)) })).filter((group) => group.rows.length);
}
export const isPeopleList = (account: LiveAccount) => account.orgChart.provider === 'deepline';

// ---------------------------------------------------------------- Reporting tree
// The saved tree as something to draw: each position, the one it reports to and the ones that report to
// it. Every line is the provider's own statement, and none is added here. A position whose stated manager
// is not among the positions returned is drawn with no line above it. Positions whose managers lead round
// in a loop have no top to hang from, so they are listed apart with no line at all.
export type TreeShape = {
  tree: OrgTree;
  byId: Map<string, OrgTreeNode>;
  managerOf: (id: string) => OrgTreeNode | undefined;
  // Direct reports, whoever has the most people under them first, then by name.
  reportsOf: (id: string) => OrgTreeNode[];
  // The top positions that have someone under them. Each is the head of a tree, the largest first.
  roots: OrgTreeNode[];
  // Positions on the chart with no line to draw: no manager stated and nobody reporting to them, or a loop.
  loose: OrgTreeNode[];
  // How many positions a tree holds from this one down, and how many levels sit under it.
  size: (id: string) => number;
  depth: (id: string) => number;
};
export function reportingTree(account: LiveAccount): TreeShape | null {
  const tree = account.orgTree;
  if (!tree || tree.status !== 'available' || !tree.nodes?.length) return null;
  const byId = new Map<string, OrgTreeNode>();
  for (const node of tree.nodes) if (!byId.has(node.id)) byId.set(node.id, node);
  const managerOf = (id: string) => {
    const stated = byId.get(id)?.managerId;
    return stated && stated !== id ? byId.get(stated) : undefined;
  };
  const under = new Map<string, OrgTreeNode[]>();
  for (const node of byId.values()) {
    const manager = managerOf(node.id);
    if (manager) under.set(manager.id, [...(under.get(manager.id) ?? []), node]);
  }
  // Measured from each top down. Each position has one manager, so what hangs from a top is a tree, and
  // whatever the walk never reaches sits in a loop of managers.
  const tops = [...byId.values()].filter((node) => !managerOf(node.id));
  const sizes = new Map<string, number>();
  const depths = new Map<string, number>();
  const measure = (id: string) => {
    let size = 1;
    let depth = 0;
    for (const report of under.get(id) ?? []) {
      measure(report.id);
      size += sizes.get(report.id)!;
      depth = Math.max(depth, depths.get(report.id)! + 1);
    }
    sizes.set(id, size);
    depths.set(id, depth);
  };
  for (const top of tops) measure(top.id);
  // A position with nobody named in it follows the ones with a name.
  const byName = (a: OrgTreeNode, b: OrgTreeNode) => Number(!a.name) - Number(!b.name) || (a.name ?? '').localeCompare(b.name ?? '') || a.id.localeCompare(b.id);
  const largestFirst = (a: OrgTreeNode, b: OrgTreeNode) => (sizes.get(b.id) ?? 0) - (sizes.get(a.id) ?? 0) || byName(a, b);
  for (const reports of under.values()) reports.sort(largestFirst);
  return {
    tree,
    byId,
    managerOf,
    reportsOf: (id) => under.get(id) ?? [],
    roots: tops.filter((node) => under.has(node.id)).sort(largestFirst),
    loose: [...tops.filter((node) => !under.has(node.id)), ...[...byId.values()].filter((node) => !sizes.has(node.id))].sort(byName),
    size: (id) => sizes.get(id) ?? 1,
    depth: (id) => depths.get(id) ?? 0,
  };
}
// What the people index says about a row working at the company now. A list read since the index was
// asked for positions says so on each row. An older saved list does not, and nothing is assumed for it.
export function employmentOf(account: LiveAccount, row: OrgRow): Employment {
  return row.employment ?? { status: 'unconfirmed', detail: `Matched by the people index for ${account.domain}. The saved list holds no position to confirm current employment. A refresh reads it.` };
}
// Employment types that say a person is engaged by a company without being employed by it. These are
// values of the index's own employment_type field for the position, matched whole. A title is never read
// for this: “Maintenance Contractor” on a full-time position is staff, and any title on a position the
// index types as Contract is not.
const NON_EMPLOYEE = new Set(['contract', 'contractor', 'independent contractor', 'freelance', 'freelancer']);
export const nonEmployee = (type?: string) => NON_EMPLOYEE.has((type ?? '').trim().toLowerCase().replace(/[\s_-]+/g, ' '));
const profileOf = (url?: string) => url?.match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1]?.toLowerCase();
// Whether a second, independent lookup places the row's person at the company: a role search returned them
// with evidence of their current employer, their identity is not in question, and the row is provably
// theirs. The index alone is one provider's record and can be wrong, so only this makes someone staff on
// the page. A person published straight from the list has only the list behind them, which is no second source.
export function corroborated(account: LiveAccount, row: OrgRow) {
  const person = row.personKey ? account.people[row.personKey] : undefined;
  if (!person || !person.foundBy.length || !person.evidence.company.length || person.needsReview) return false;
  // The same profile on both sides, or, where one side has none, the only row joined to that person.
  const [mine, theirs] = [profileOf(row.linkedinUrl), profileOf(person.linkedinUrl)];
  return mine && theirs ? mine === theirs : account.orgChart.rows.filter((other) => other.personKey === person.key).length === 1;
}
// Where a row of a people list stands, from both sources. An affiliation the index states wins over
// everything else: an investor a role search also returned is still an investor, and so is a contractor.
// Two sources placing a role at the company do not make its holder an employee when the position itself
// is typed as contract or freelance. That is read here from the saved type, so a record saved with such a
// position marked as current is shown correctly without being researched again.
//   corroborated  a role search and the list both place the person at the company
//   listed        only the index says their main position is here
//   affiliated    the index shows a position here that is not a place on the staff: a main position
//                 elsewhere, or a contract or freelance engagement
//   unconfirmed   the index matched them and returned no position
export type Standing = 'corroborated' | 'listed' | 'affiliated' | 'unconfirmed';
export const isContract = (account: LiveAccount, row: OrgRow) => nonEmployee(employmentOf(account, row).employmentType);
export function standingOf(account: LiveAccount, row: OrgRow): Standing {
  const index = employmentOf(account, row).status;
  if (index === 'affiliated' || isContract(account, row)) return 'affiliated';
  if (corroborated(account, row)) return 'corroborated';
  return index === 'current' ? 'listed' : 'unconfirmed';
}
// The order the index's own seniority levels read in, most senior first. A level it does not name sorts last.
const seniorityOrder = ['owner / partner', 'owner', 'partner', 'cxo', 'vice president', 'director', 'experienced manager', 'manager', 'entry level manager', 'strategic', 'senior', 'entry level', 'entry', 'in training', 'unpaid'];
export const seniorityRank = (level?: string) => {
  const at = seniorityOrder.indexOf((level ?? '').trim().toLowerCase());
  return at < 0 ? seniorityOrder.length : at;
};
// The buying group's contact fields by how each lookup ended. `notLookedUp` covers a field no run has tried
// and one a run left for lack of allowance. Both are retried by a refresh.
// Work emails and phones are counted apart, since they are different lookups with different outcomes.
export type FieldOutcome = { total: number; found: number; missing: number; failed: number; notLookedUp: number; pending: number };
export function contactOutcomes(account: LiveAccount): { email: FieldOutcome; phone: FieldOutcome } {
  const people = buyingGroup(account);
  const of = (name: 'email' | 'phone'): FieldOutcome => {
    const count = { total: people.length, found: 0, missing: 0, failed: 0, notLookedUp: 0, pending: 0 };
    for (const person of people) {
      const state = fieldState(account, person[name]);
      if (state === 'found' && person[name].value) count.found++;
      // A field a refresh is looking up again is open until the new answer is saved.
      else if (state === 'pending' || lookingUp(account, person.key, name)) count.pending++;
      else if (state === 'error') count.failed++;
      else if (state === 'skipped') count.notLookedUp++;
      else count.missing++;
    }
    return count;
  };
  return { email: of('email'), phone: of('phone') };
}
export function titleGroups(people: LivePerson[]) {
  const labels = [...titleBands.map(([, label]) => label), 'Individual contributor titles'];
  const band = (title: string) => titleBands.find(([pattern]) => pattern.test(title))?.[1] ?? labels.at(-1)!;
  return labels.map((label) => ({ label, people: people.filter((person) => band(person.title) === label) })).filter((group) => group.people.length);
}

// ---------------------------------------------------------------- Formatting
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Dates are shown in UTC so the server and the browser agree.
export function day(iso?: string) {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}` : '';
}
export function time(iso?: string) {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC` : '';
}
export const dayTime = (iso?: string) => [day(iso), time(iso)].filter(Boolean).join(', ');
export function money(usd?: number) {
  if (!usd) return '';
  if (usd >= 1e9) return '$' + (usd / 1e9).toFixed(usd >= 1e10 ? 0 : 1).replace(/\.0$/, '') + 'B';
  if (usd >= 1e6) return '$' + Math.round(usd / 1e6) + 'M';
  return '$' + Math.round(usd / 1e3) + 'K';
}
// Providers report sources and misses as codes such as no_provider_candidates or series_f. Shown to a rep, they read as words.
export const words = (text?: string) => (text ?? '').replace(/\b[a-z0-9]+(?:_[a-z0-9]+)+\b/g, (code) => code.replaceAll('_', ' '));
export const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
// Evidence arrives as key=value pairs, such as title=Vice President of Engineering.
export function evidencePair(line: string): [string, string] | null {
  const at = line.indexOf('=');
  if (at < 1 || /\s/.test(line.slice(0, at))) return null;
  return [sentenceCase(words(line.slice(0, at)).replaceAll('_', ' ')), line.slice(at + 1)];
}
export const plural = (n: number, word: string, many = word + 's') => n + ' ' + (n === 1 ? word : many);
// What the header says for a run. A run that stopped saving is named as that, not as still researching.
export const runState = (account: LiveAccount) => (isStalled(account) ? 'Research stopped responding' : runLabel[account.run.status]);
export const runLabel: Record<string, string> = { queued: 'Starting', running: 'Researching', completed: 'Research complete', failed: 'Research failed', cancelled: 'Research stopped' };

// ---------------------------------------------------------------- Account search
// What "Search account" looks through: the buying group, everyone on the org chart, and the company facts.
// The shape is the one the shared search dialog takes. A person opens their inspector, an org chart
// row opens its department, and a fact copies.
export type LiveSearchEntry = { scope: string; key: string; title: string; details: string[]; meta?: string; tag?: string; tone?: string; photo?: string; initials?: string; href?: string };
export const liveSearchScopes: [string, string][] = [
  ['people', 'Buying group'],
  ['org', 'Org chart'],
  ['facts', 'Facts'],
];
export function liveSearchIndex(account: LiveAccount): LiveSearchEntry[] {
  const published = buyingGroup(account);
  const keys = new Set(published.map((person) => person.key));
  const rowOf = new Map(account.orgChart.rows.filter((row) => row.personKey).map((row) => [row.personKey!, row]));
  const face = (name: string, photo?: Photo | null) => ({ photo: photoSrc(account, photo) ?? undefined, initials: initials(name) });
  const id = account.identity;
  const facts: [string, string | undefined][] = [
    ['Website', account.domain],
    ['Headquarters', id.hq],
    ['Employees', id.headcount?.toLocaleString('en-US')],
    ['Industry', id.industry],
    ['Founded', id.foundedYear ? String(id.foundedYear) : undefined],
    ['Funding', id.totalFundingUsd ? money(id.totalFundingUsd) : undefined],
    ['LinkedIn', id.linkedinUrl],
  ];
  return [
    ...published.map((person): LiveSearchEntry => ({
      scope: 'people',
      key: person.key,
      title: person.name,
      details: [person.title, person.relevance ?? '', person.email.status === 'found' ? (person.email.value ?? '') : ''].filter(Boolean),
      meta: person.org?.department ?? person.team,
      tag: roleName(person.buyingRole?.label) || undefined,
      tone: person.buyingRole?.basis === 'evidence' ? 'dark' : '',
      ...face(person.name, portraitOf(person, rowOf.get(person.key))),
      href: liveTo(account.domain, '', null, { person: person.key }),
    })),
    ...account.orgChart.rows
      .filter((row) => !(row.personKey && keys.has(row.personKey)))
      .map((row): LiveSearchEntry => ({
        scope: 'org',
        key: row.id,
        title: row.name,
        details: [row.title, row.department].filter(Boolean),
        meta: [row.department, tierLabel(row)].filter(Boolean).join(' · '),
        ...face(row.name, row.photo),
        href: isPeopleList(account) ? liveTo(account.domain, 'org') : liveTo(account.domain, 'org', null, { dept: row.department || 'No department listed' }),
      })),
    // A position on the reporting tree that is nobody above: not a roster row, and not in the buying group.
    ...(account.orgTree?.status === 'available' ? account.orgTree.nodes : [])
      .filter((node) => node.name && !node.rowId && !(node.personKey && keys.has(node.personKey)))
      .map((node): LiveSearchEntry => ({ scope: 'org', key: 'tree-' + node.id, title: node.name!, details: [node.title].filter(Boolean), meta: account.orgTree!.source, initials: initials(node.name!), href: liveTo(account.domain, 'org') })),
    ...facts.filter((fact): fact is [string, string] => Boolean(fact[1])).map(([label, value]): LiveSearchEntry => ({ scope: 'facts', key: label, title: label, details: [value] })),
  ];
}
// The inspector a page shows: the published person named in ?person=, or none.
export const openPerson = (account: LiveAccount, key: string | string[] | undefined) => {
  const person = account.people[(Array.isArray(key) ? key[0] : key) ?? ''];
  return person?.publishedAt ? person : undefined;
};
