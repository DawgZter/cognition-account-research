// The account store. One JSON document per researched domain, written only by the agent and read by the web app.
// apps/web/lib/live.ts reads the same documents, so a change to these shapes needs a matching change there.
//
// Two places can hold the documents. A local workspace keeps them as files under work/accounts. A deployed
// server has no disk that outlives a request, so it keeps them in a private Vercel Blob store that the
// web app reads with the same token: <prefix>/<domain>.json and <prefix>/photos/<domain>/<file>.
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

export const SCHEMA = 1;

export type FieldStatus = 'pending' | 'found' | 'missing' | 'error' | 'skipped';
export type ContactField = {
  status: FieldStatus;
  value?: string;
  source?: string;
  validated?: boolean;
  validation?: string;
  lineType?: string;
  detail?: string;
  checkedAt?: string;
};
// A portrait saved beside the account. The image is copied once from the person's own LinkedIn profile,
// after the profile is checked against their name, so pages never depend on an expiring provider link.
// `tried` lists the sources asked, so a missing photo reads as what was looked up and never as a fact about the person.
export type Photo = { status: FieldStatus; file?: string; type?: string; source?: string; detail?: string; tried?: string[]; checkedAt?: string };
export type BuyingRole = {
  label: string;
  // "title" means inferred from the job title alone. "evidence" needs a statement a rep can check.
  basis: 'title' | 'evidence';
  rationale: string;
};
export type OrgPlacement = { department?: string; jobFunction?: string; tier?: number; subTier?: number; lastUpdated?: string; source: string };
export type Person = {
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
  // The search questions that returned this person.
  foundBy: string[];
  evidence: { role: string[]; company: string[]; identity: string[] };
  observedAt: string;
  // Present once the person is published to the account page.
  publishedAt?: string;
  buyingRole?: BuyingRole;
  relevance?: string;
  team?: string;
  email: ContactField;
  phone: ContactField;
  photo?: Photo;
  org?: OrgPlacement;
};
export type Search = { at: string; question: string; roles: string[]; seniority?: string[]; limit: number; found: number; newPeople: number; missReason?: string; error?: string };
export type OrgRow = {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  title: string;
  department: string;
  jobFunction?: string;
  tier?: number;
  subTier?: number;
  lastUpdated?: string;
  accuracy?: number;
  personKey?: string;
  // Settled once by the org chart photo pass: the portrait, or what was tried, and the profile it resolved to.
  photo?: Photo;
  linkedinUrl?: string;
  location?: string;
  // What a people list says about this person working at the company now. A row from ZoomInfo carries
  // none: there the provider's own record is the evidence.
  employment?: Employment;
};
// A people index matches anyone with a current position at the company's domain: employees, and also
// investors, board members, advisers and people whose profile was never updated.
//   current      the index returned that position and it is the person's main one: the one the index
//                marks as default, their only current employer, or the one their headline title belongs to
//   affiliated   the index returned a current position here, and the person's main position is elsewhere:
//                an investor, a board member, an adviser or a second job. Confirmed, and not staff
//   unconfirmed  a match and no more: the index returned no position at the domain
// `detail` says what was returned, in words a rep can check. `function`, `seniority` and `employmentType`
// are the index's own reading of the position here. Nothing is read from the wording of a title.
export type Employment = {
  status: 'current' | 'affiliated' | 'unconfirmed';
  detail: string;
  positionTitle?: string;
  since?: string;
  function?: string;
  seniority?: string;
  employmentType?: string;
  currentEmployers?: number;
};
// A person-to-manager edge between two rows of the chart. Neither rows provider returns one, so nothing
// writes these. The reporting lines a provider does state are The Org's, and they are kept whole, with
// their own provenance, in the account's `orgTree` below.
export type ReportingLine = { person: string; manager: string; provider: string; recordedAt: string };
// One position on the reporting tree, as The Org returned it.
export type OrgTreeNode = {
  id: string;
  // The provider's own number for the position, kept so a line can be traced back to its record.
  positionId?: number;
  // Absent for a position the provider lists with nobody named in it. The position stays, so the chain
  // of managers through it is the one the provider stated.
  name?: string;
  title: string;
  // The position this one reports to, exactly as given. Null at the top of the chart. Never inferred.
  managerId: string | null;
  nodeType?: string;
  // Set by the agent, never by the provider: the looked-up person and the roster row this position is.
  // The Org gives a name and a title and no profile, so a position is joined only on its whole name, and
  // only when one position, at most one person and at most one row carry it (see linkOrgTree).
  personKey?: string;
  rowId?: string;
};
// The reporting tree of the company: who reports to whom, as one provider states it. It is saved beside
// the roster in `orgChart` and replaces none of it. Everyone already on the account stays where they are,
// and a person the tree does not name is simply not on it.
export type OrgTree = {
  status: 'not_run' | 'pending' | 'available' | 'unavailable' | 'error';
  provider: 'theorg';
  source: string;
  // The request the positions came from. It carries the domain and no credential.
  endpoint?: string;
  // "api": this server read them. "file": they were seeded from a saved response of the same request,
  // named in `file`, without a new call.
  origin?: 'api' | 'file';
  file?: string;
  // When the positions shown were read from the provider. A failed refresh keeps the earlier tree and
  // this date with it. `triedAt` is the latest attempt, whatever came of it, and `seededAt` is when a
  // saved response was written into the record.
  checkedAt?: string;
  triedAt?: string;
  seededAt?: string;
  detail?: string;
  // How many requests the latest read took, counting retries.
  attempts?: number;
  fetched?: { returned: number; kept: number; unnamed: number; repeated: number; dropped: number; tops: number; unlinked: number };
  nodes: OrgTreeNode[];
};
// Which provider the rows came from. ZoomInfo places people in departments and tiers. Deepline's people
// index lists who works at the company, with a title and no placement, so those rows carry no tier at all.
export type OrgProvider = 'zoominfo' | 'deepline';
export type OrgChart = {
  status: 'not_run' | 'pending' | 'available' | 'unavailable' | 'error';
  source: string;
  // Absent on records written before the second provider existed. Those are ZoomInfo's.
  provider?: OrgProvider;
  checkedAt?: string;
  detail?: string;
  company?: { id: string; name: string; website: string };
  totalReported?: number;
  filter?: string;
  truncated?: boolean;
  // What the latest read returned: the allowance, ZoomInfo's reported total, and the people actually kept.
  fetched?: { limit: number; companyTotal?: number; reported?: number; pages: number; returned: number; unique: number; repeated: number; unnamed: number; order: string };
  rows: OrgRow[];
  // Where the photo pass over the rows stands. A pass starts when a research tool or `npm run photos`
  // launches one, and runs on after the research run it was launched in, a batch at a time. "paused" means
  // rows are still waiting for the next launch. Nothing resumes it by itself.
  // `worker` names the durable pass that holds it, so two passes never work the same rows.
  photos?: { status: 'running' | 'paused' | 'done'; updatedAt: string; error?: string; worker?: string };
  // Only edges a provider states. Tier data never creates one, and neither does anything a model writes.
  reportingLines: ReportingLine[];
};
export type Step = { at: string; label: string; status: 'running' | 'done' | 'failed' | 'skipped'; detail?: string; source?: string };
export type Run = {
  id: string;
  kind: 'first' | 'refresh';
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  // "agent" is a reasoning model choosing each lookup. "scripted" is a fixed sequence with no model.
  mode: 'agent' | 'scripted';
  model: string;
  sessionId?: string;
  startedAt: string;
  updatedAt: string;
  finishedAt?: string;
  error?: string;
  summary?: string;
  // Set when the scripted pass takes the run, so a message delivered twice cannot run it twice.
  claimedAt?: string;
  // Paid lookups started in this run, counted against the run's allowances: contact fields and portraits
  // for the buying group, and the batches and follow-up lookups of an org chart photo pass launched for it.
  lookups: { email: number; phone: number; photo?: number; orgPhotoBatches?: number; orgPhotoGaps?: number };
  // The contact fields a lookup was started for in this run, as "<person key>:<field>", so none is bought twice.
  tried?: string[];
  // Held while one server reads the reporting tree for this run, so every other server working the run
  // waits for what it saves instead of asking the provider again. `by` names the read, `at` is when it
  // was taken, and a claim older than a read can last is one its holder left behind (see readOrgTree).
  treeRead?: { by: string; at: string };
  steps: Step[];
};
export type Coverage = { role: string; status: 'covered' | 'searched' | 'waiting' | 'limited'; people: string[]; note: string };
export type Gap = { at: string; question: string; reason: string };
export type Identity = {
  status: 'pending' | 'resolved' | 'unresolved' | 'error';
  source: string;
  checkedAt?: string;
  detail?: string;
  name?: string;
  // What the company does, in a provider's own words, with the provider and the day it was read. The
  // company lookup returns facts and no description, so this comes from its own lookup and is absent when
  // that returned none. `summary` is a shorter statement of the same when the provider holds one.
  description?: string;
  summary?: string;
  descriptionSource?: string;
  describedAt?: string;
  linkedinUrl?: string;
  industry?: string;
  headcount?: number;
  hq?: string;
  hqCountry?: string;
  foundedYear?: number;
  totalFundingUsd?: number;
  fundingStage?: string;
  lastFundingDate?: string;
};
export type Account = {
  schema: number;
  domain: string;
  createdAt: string;
  updatedAt: string;
  identity: Identity;
  run: Run;
  history: Pick<Run, 'id' | 'kind' | 'status' | 'mode' | 'model' | 'startedAt' | 'finishedAt' | 'error'>[];
  // Everyone a lookup returned. Only people with publishedAt appear on the account page.
  people: Record<string, Person>;
  searches: Search[];
  orgChart: OrgChart;
  // Absent on an account no run has read a reporting tree for, which includes every record saved before
  // the tree existed. A refresh reads it.
  orgTree?: OrgTree;
  recommendation?: { person: string; rationale: string; basis: 'agent' | 'scripted'; at: string };
  coverage: Coverage[];
  gaps: Gap[];
  stopReason?: string;
};

// ---------------------------------------------------------------- Location
// Both apps default to <repository>/work/accounts, which the repository already ignores.
function repositoryRoot(from = process.cwd()) {
  for (let dir = resolve(from); ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'apps', 'web', 'package.json'))) return dir;
    if (dirname(dir) === dir) return resolve(from);
  }
}
// A deployed server (Vercel sets VERCEL) always uses the Blob store: a file written there is gone with the
// request. Anywhere else the files are used unless ACCOUNT_STORE=blob asks for the hosted store, so a
// token that happens to be in a local environment never sends local research to the hosted records.
export type StoreKind = 'files' | 'blob';
export const storeKind = (env: NodeJS.ProcessEnv = process.env): StoreKind => (env.ACCOUNT_STORE === 'blob' || (env.VERCEL && env.ACCOUNT_STORE !== 'files') ? 'blob' : 'files');
export const storeDir = () => (process.env.ACCOUNT_STORE_DIR ? resolve(process.env.ACCOUNT_STORE_DIR) : join(repositoryRoot(), 'work', 'accounts'));
// Where the hosted records sit inside the Blob store. A preview deployment can be given its own prefix
// so it never writes over production's accounts.
export const blobPrefix = (env: NodeJS.ProcessEnv = process.env) => (env.ACCOUNT_STORE_PREFIX || 'accounts').replace(/^\/+|\/+$/g, '');
const safeDomain = (domain: string) => {
  if (!/^[a-z0-9.-]+$/.test(domain) || domain.includes('..')) throw new Error('Not a normalized domain: ' + domain);
  return domain;
};
// Portraits for one account, as <person key>.<extension>. Files only: the hosted store has no directories.
export const photoDir = (domain: string) => join(storeDir(), 'photos', safeDomain(domain));
const fileFor = (domain: string) => join(storeDir(), safeDomain(domain) + '.json');
const blobFor = (domain: string) => `${blobPrefix()}/${safeDomain(domain)}.json`;
const photoBlobFor = (domain: string, file: string) => {
  if (!/^[a-z0-9-]+\.(jpg|png|webp)$/.test(file)) throw new Error('Not a portrait file name: ' + file);
  return `${blobPrefix()}/photos/${safeDomain(domain)}/${file}`;
};

// ---------------------------------------------------------------- Hosted store
// The few Blob calls the store makes. Tests replace them with an in-memory stand-in.
export type BlobClient = {
  // The document and the version it was read at, or null when there is none.
  read(path: string): Promise<{ text: string; version: string } | null>;
  // Writes only if the document is still at `version` (null: only if it does not exist yet).
  // Resolves false when someone else wrote first, so the caller reads again and reapplies its change.
  write(path: string, text: string, version: string | null): Promise<boolean>;
  put(path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
};
let injected: BlobClient | null = null;
export const setBlobClient = (client: BlobClient | null) => void (injected = client);
// The version a write must name for a document that was read.
//
// A GET of a record large enough to be compressed in transit answers with a weak validator, W/"hash".
// HEAD, list and the store's own comparison use the strong form, "hash", for that same version. A write
// that names the weak form is refused every time, as if someone else had written first. So the version
// kept from a read is always the strong form: the hash is the same, only the transport marker is dropped.
export const writeVersion = (etag: string) => etag.trim().replace(/^W\//i, '');

// The part of the Blob SDK the store uses. Tests pass a stand-in that behaves like the real store.
export type BlobSdk = {
  get(path: string, options: { access: 'private'; token: string; useCache: false }): Promise<{ statusCode: number; stream: ReadableStream<Uint8Array> | null; blob: { etag: string } } | null>;
  put(path: string, body: string | Buffer, options: { access: 'private'; token: string; contentType: string; addRandomSuffix: false; ifMatch?: string; allowOverwrite?: boolean }): Promise<unknown>;
  list(options: { prefix: string; token: string; cursor?: string; limit: number }): Promise<{ blobs: { pathname: string }[]; hasMore: boolean; cursor?: string }>;
  BlobPreconditionFailedError: new (...args: any[]) => Error;
};
export function blobClientFor(blob: BlobSdk, token: string): BlobClient {
  const access = 'private' as const;
  return {
    async read(path) {
      // Read from origin, never the CDN: a change is applied to exactly what was read.
      const found = await blob.get(path, { access, token, useCache: false });
      if (!found || found.statusCode !== 200 || !found.stream) return null;
      return { text: await new Response(found.stream).text(), version: writeVersion(found.blob.etag) };
    },
    async write(path, text, version) {
      try {
        await blob.put(path, text, { access, token, contentType: 'application/json', addRandomSuffix: false, ...(version ? { ifMatch: writeVersion(version) } : { allowOverwrite: false }) });
        return true;
      } catch (error) {
        // Written by someone else since the read, or created by someone else a moment ago.
        if (error instanceof blob.BlobPreconditionFailedError) return false;
        if (!version && /already exists|allowOverwrite/i.test(String((error as Error)?.message))) return false;
        throw error;
      }
    },
    async put(path, bytes, contentType) {
      await blob.put(path, Buffer.from(bytes), { access, token, contentType, addRandomSuffix: false, allowOverwrite: true });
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
}
let real: Promise<BlobClient> | null = null;
// The SDK is loaded on first use, so a local run that never touches the hosted store never loads it.
function blobClient(): Promise<BlobClient> {
  if (injected) return Promise.resolve(injected);
  return (real ??= (async () => {
    const token = process.env.BLOB_READ_WRITE_TOKEN;
    if (!token)
      throw new Error('The hosted account store is not configured: connect a private Vercel Blob store to this project so BLOB_READ_WRITE_TOKEN is set.');
    return blobClientFor((await import('@vercel/blob')) as unknown as BlobSdk, token);
  })());
}

// ---------------------------------------------------------------- Reads and writes
export const now = () => new Date().toISOString();
export function emptyAccount(domain: string, run: Run): Account {
  const at = now();
  return {
    schema: SCHEMA,
    domain,
    createdAt: at,
    updatedAt: at,
    identity: { status: 'pending', source: 'Deepline company-to-info' },
    run,
    history: [],
    people: {},
    searches: [],
    orgChart: { status: 'not_run', source: 'Org chart', rows: [], reportingLines: [] },
    coverage: [],
    gaps: [],
  };
}
export const newRun = (kind: Run['kind'], mode: Run['mode'], model: string): Run => {
  const at = now();
  return { id: randomUUID(), kind, status: 'queued', mode, model, startedAt: at, updatedAt: at, lookups: { email: 0, phone: 0 }, steps: [] };
};

const parse = (text: string) => {
  const account = JSON.parse(text) as Account;
  return account.schema === SCHEMA ? account : null;
};
export async function readAccount(domain: string): Promise<Account | null> {
  if (storeKind() === 'blob') {
    const found = await (await blobClient()).read(blobFor(domain));
    return found ? parse(found.text) : null;
  }
  try {
    return parse(await readFile(fileFor(domain), 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}
export async function listDomains() {
  if (storeKind() === 'blob') {
    const prefix = blobPrefix() + '/';
    return (await (await blobClient()).list(prefix)).filter((path) => path.endsWith('.json') && !path.slice(prefix.length).includes('/')).map((path) => path.slice(prefix.length, -5));
  }
  try {
    return (await readdir(storeDir())).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -5));
  } catch {
    return [];
  }
}
// Saves a portrait's bytes under the account, replacing an earlier one with the same name.
export async function writePhoto(domain: string, file: string, bytes: Uint8Array, type: string) {
  if (storeKind() === 'blob') return (await blobClient()).put(photoBlobFor(domain, file), bytes, type);
  const dir = photoDir(domain);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, file + '.tmp'), bytes);
  await rename(join(dir, file + '.tmp'), join(dir, file));
}

// A change is a function of the document it is handed and nothing else. In the hosted store it can run
// more than once: when another server instance wrote first, the document is read again and the change is
// reapplied to the newer copy. So a change that reports something to its caller (a flag, a count) must
// set it afresh every time it runs, never add to what an earlier attempt left behind.
// Returning false leaves the stored document untouched, including its timestamps.
type Change = (account: Account) => void | false | Account;
export function updateAccount(domain: string, change: Change, create?: () => Account): Promise<Account> {
  return storeKind() === 'blob' ? updateBlob(domain, change, create) : updateFile(domain, change, create);
}
const missing = (domain: string) => new Error('No account record for ' + domain + '. Start research for the domain first.');
const stamp = (account: Account) => {
  account.updatedAt = account.run.updatedAt = now();
  return account;
};

// Files. Lookups for one account settle concurrently, so every change is a read-modify-write under a lock.
// The in-process chain orders writers in this server. The lock directory covers a second process.
const chains = new Map<string, Promise<unknown>>();
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
async function withLock<T>(file: string, work: () => Promise<T>): Promise<T> {
  const lock = file + '.lock';
  for (let attempt = 0; ; attempt++) {
    try {
      await mkdir(lock);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const age = await stat(lock).then((s) => Date.now() - s.mtimeMs, () => 0);
      if (age > 15_000) await rm(lock, { recursive: true, force: true });
      else if (attempt > 400) throw new Error('The account store is locked: ' + lock);
      else await sleep(25);
    }
  }
  try {
    return await work();
  } finally {
    await rm(lock, { recursive: true, force: true });
  }
}
function updateFile(domain: string, change: Change, create?: () => Account): Promise<Account> {
  const file = fileFor(domain);
  const next = (chains.get(file) ?? Promise.resolve()).catch(() => {}).then(async () => {
    await mkdir(dirname(file), { recursive: true });
    return withLock(file, async () => {
      let account = await readAccount(domain);
      if (!account) {
        if (!create) throw missing(domain);
        account = create();
      }
      const changed = change(account);
      if (changed === false) return account;
      account = stamp(changed ?? account);
      const temporary = file + '.' + randomUUID() + '.tmp';
      await writeFile(temporary, JSON.stringify(account, null, 2));
      await rename(temporary, file);
      return account;
    });
  });
  chains.set(file, next);
  return next;
}

// Hosted. There is no lock to take, so a write names the version it read and is refused if the document
// has moved on. Changes that arrive while a write is in flight are applied together in the next one:
// lookups that settle at the same moment cost one write, not one each.
type Waiting = { change: Change; create?: () => Account; resolve: (account: Account) => void; reject: (error: unknown) => void };
const waiting = new Map<string, Waiting[]>();
const writing = new Set<string>();
function updateBlob(domain: string, change: Change, create?: () => Account): Promise<Account> {
  const path = blobFor(domain);
  return new Promise<Account>((resolve, reject) => {
    waiting.set(path, [...(waiting.get(path) ?? []), { change, create, resolve, reject }]);
    void drain(path, domain);
  });
}
async function drain(path: string, domain: string) {
  if (writing.has(path)) return;
  writing.add(path);
  try {
    for (let batch = waiting.get(path); batch?.length; batch = waiting.get(path)) {
      waiting.delete(path);
      await commit(path, domain, batch).catch((error) => batch!.forEach((item) => item.reject(error)));
    }
  } finally {
    writing.delete(path);
  }
}
async function commit(path: string, domain: string, batch: Waiting[]) {
  const client = await blobClient();
  for (let attempt = 0; ; attempt++) {
    const found = await client.read(path);
    let account = found ? parse(found.text) : null;
    let dirty = false;
    // Each change works on its own copy, so one that throws leaves the others' work intact.
    const settle: (() => void)[] = [];
    for (const item of batch) {
      try {
        const draft = account ? structuredClone(account) : item.create?.();
        if (!draft) throw missing(domain);
        const changed = item.change(draft);
        if (changed === false) {
          settle.push(() => item.resolve(draft));
          continue;
        }
        const next = stamp(changed ?? draft);
        account = next;
        dirty = true;
        settle.push(() => item.resolve(next));
      } catch (error) {
        settle.push(() => item.reject(error));
      }
    }
    if (!dirty || (await client.write(path, JSON.stringify(account), found?.version ?? null))) return settle.forEach((done) => done());
    if (attempt >= 20) throw new Error('The account record for ' + domain + ' kept changing and could not be saved.');
    await sleep(20 + Math.random() * 40 * (attempt + 1));
  }
}

// ---------------------------------------------------------------- Run activity
// A step is what the page shows while research runs. Starting one returns a function that settles it.
export async function startStep(domain: string, label: string, source?: string) {
  const at = now();
  await updateAccount(domain, (account) => {
    account.run.steps.push({ at, label, status: 'running', source });
  });
  return (status: Step['status'], detail?: string) =>
    updateAccount(domain, (account) => {
      const step = account.run.steps.find((s) => s.at === at && s.label === label);
      if (step) Object.assign(step, { status, detail });
    });
}
