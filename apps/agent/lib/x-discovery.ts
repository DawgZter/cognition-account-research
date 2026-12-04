// The separate lookup every published buying-group person passes through once: a search for a personal
// address to look up by, then a lookup of their professional X profile. The signals specialist asks for
// it through its discover_x_profiles tool, for everybody at once, and gets back how it stands for each
// person. It covers the people who already have a verified handle as well as those who have none.
//
// It works in three steps, and neither of the first two establishes anything:
//
//   1. A personal address to look up by.  Deepline is asked by the LinkedIn address the account already
//      holds for the person: ContactOut first, then Wiza, then Lima, each only when nothing came before.
//      What comes back is a candidate. An address a provider returns is not known to be the person's.
//   2. A profile to consider.  One remote tool, find_professional_x_profile, is asked with the person's
//      name, their LinkedIn address, the company's domain and that address when there is one. What it
//      returns is again a candidate, drawn from indexed data about people.
//   3. Something independent.  For a person who already has a verified handle, that handle is the check:
//      a candidate that is the same handle confirms it, and any other candidate is dropped. For a person
//      with none, the candidate becomes a verified handle in one of two ways. When the lookup answered
//      with exactly one account, from a record it says it matched by the very LinkedIn address the
//      account holds for the person and by their full name, and stated a list of cautions that is
//      empty, the address is the tie and the handle stands on the lookup (lookupTie below says all of
//      what is asked, and anything short of it is no tie). Failing that, an independent public page has
//      to tie it to them: a check made by the corroboration module handed in as `corroborate`. With
//      neither, the candidate is used for nothing.
//      A verified handle is one that stands on something this server asked for itself
//      (lib/x-authorship.ts). A handle a provider's profile states for the person is not one: it is
//      another index's record, and the two can carry the same upstream record, so the lookup suggesting
//      that same handle confirms nothing. That person is treated as having no handle, and what the
//      lookup suggests goes to the check.
//      A handle that stands on an earlier answer of this lookup is not a check on a later one either:
//      it is the same lookup. When the lookup is made again for such a person, the later answer is the
//      one that counts. The same handle tied again stands on the new answer. Any other answer the lookup
//      finishes withdraws the tie: the handle becomes a candidate, what was read as theirs on it is
//      withheld, and the public check can still confirm it. A lookup that did not finish changes
//      nothing. A handle a public page confirms is never touched by any of this.
//
// What is private stays in this file's memory and nowhere else. The address is never written to the
// account record, a step, an error, a log or a tool's answer, and neither is a candidate handle that was
// not confirmed, nor anything a provider or the lookup said in its own words. The record keeps how each
// person's lookup ended, in fixed sentences. The address is also kept apart from the contact card: one
// that is the person's known work address, or on the company's own domain, is not a personal address and
// is not used, and nothing here ever writes to a card.
//
// One person's answers are only ever that person's. Each is asked about by their own LinkedIn address, an
// answer that is about another profile is dropped, a profile suggested for two people is nobody's, and a
// handle already verified as somebody else's stays theirs.
//
// The lookup is asked at one fixed address and for one tool. PROFILE_LOOKUP_MCP_URL has to be exactly
// that address, and PROFILE_LOOKUP_MCP_TOKEN is sent to it in a header and to nothing else. No redirect
// is followed. The server's other tools are never called.
//
// Asking costs money, so nobody is paid for twice. A provider that has answered for a person, with an
// address or with none, is never asked about them again, in this run or a later one. A lookup that
// settled stands for a month. One that did not finish is tried again by itself in the next run, and
// within a run only when the caller names the person, three times at most.
//
// One round at a time asks for an account, and calls can overlap: a model calls tools side by side, and
// more than one server can work a run. So a round takes its place on the record before anybody is asked,
// under a name of its own, and three things follow from the place and never from a copy of the record
// read earlier:
//   who is asked   decided on the record as it is when the place is taken. A round that finished a moment
//                  before has answered for its people, and they are not asked about again.
//   the place      renewed on a timer while the round works, since a provider can be slow for longer than
//                  a place lasts. A round still at work is then never taken for one that died. A round
//                  that died stops renewing, and past `claimMs` another takes the place over.
//   what is saved  only by the round that still holds the place. One that lost it, because it was held up
//                  for longer than a place lasts, asks about nobody else, saves no handle and no outcome,
//                  and leaves the place to whoever holds it: the later round's answers are the record.
// Taking a place over is the one case where a person can be paid for twice, and the earlier round had
// by then been silent for five minutes.
import { randomUUID } from 'node:crypto';
import { deeplineStatus, ProviderError, runPlay } from './deepline.ts';
import { publicUrl, type SignalDeps } from './signals.ts';
import { now, readAccount, startStep, updateAccount, type Account, type Person, type Run } from './store.ts';
import { independent, LOOKUP_MATCH, standingOf } from './x-authorship.ts';
import { companyLike, profileHandle } from './x-handles.ts';
import { xHandle, xSearchStatus } from './x-search.ts';
import { ensureXState, handleOwner, handleStanding, keepHandles, surveyedHandles, verifiedHandles, withdrawLookup, xState, type XDiscovery, type XHandleCandidate } from './x-signals.ts';

// ---------------------------------------------------------------- Settings
export const PROFILE_MCP = { url: 'https://niamonx-profile-mcp.vercel.app/api/mcp', tool: 'find_professional_x_profile', protocol: '2025-06-18', timeoutMs: 45_000, attempts: 2 };
export const DISCOVERY_SOURCE = 'Profile lookup';
// Who is asked for a personal address, in order, and with what. These are the calls and the fields the
// personal-email play uses for the same three providers.
export const EMAIL_STAGES = [
  { provider: 'contactout', action: 'contactout_linkedin_contact_info', input: (linkedin: string) => ({ profile: linkedin, email_type: 'personal', include_phone: false }) },
  { provider: 'wiza', action: 'wiza_reveal_person', input: (linkedin: string) => ({ linkedin_url: linkedin, enrichment_level: 'partial', email_options: 'personal' }) },
  { provider: 'limadata', action: 'limadata_find_personal_email', input: (linkedin: string) => ({ linkedin_url: linkedin }) },
] as const;
// How many people at once, how many tries a person gets in one run, how long an outcome stands, how long
// private values are held in memory, how long a round under way holds its place without renewing it, and
// how often it renews it. One batch can outlast `claimMs` by itself: three providers at a minute each, a
// lookup tried twice, and a check that reads public pages. So the place is kept by renewing it every
// `beatMs`, and `claimMs` is only how long a round that has gone silent is waited for.
export const discoveryLimits = { together: 3, attempts: 3, staleMs: 30 * 86_400_000, heldMs: 30 * 60_000, claimMs: 5 * 60_000, beatMs: 30_000, emailTimeoutSeconds: 60 };
const setting = (name: string, fallback: number, env: NodeJS.ProcessEnv = process.env) => {
  const value = Number(env[name]);
  return env[name] !== undefined && env[name] !== '' && Number.isInteger(value) && value >= 0 ? value : fallback;
};
// How many people one run may ask about.
export const discoveryAllowance = (env: NodeJS.ProcessEnv = process.env) => setting('RESEARCH_MAX_PROFILE_LOOKUPS', 12, env);
// Whether an outcome that settled has stood longer than it is kept for. A stale outcome is no outcome.
export const discoveryStale = (prior: XDiscovery, nowMs = Date.now()) => prior.settled && nowMs - Date.parse(prior.at) > discoveryLimits.staleMs;
// Where one person's lookup stands in a run, and so what a further call would do about it. The round
// below and the readback of who has been reached (lib/x-coverage.ts) both go by this, so they cannot
// come to say different things.
//   settled        an outcome that stands: it settled, and within the time one is kept for
//   lookup         never made, settled too long ago to stand, or left unfinished by an earlier run.
//                  The next call makes it by itself
//   retry_by_name  it did not finish in this run, and is tried again only when the person is named
//   tried_out      it did not finish in this run and has been tried as often as it will be
export type DiscoveryStep = 'settled' | 'lookup' | 'retry_by_name' | 'tried_out';
export const discoveryStep = (prior: XDiscovery | undefined, runId: string): DiscoveryStep =>
  !prior ? 'lookup' : prior.settled ? (discoveryStale(prior) ? 'lookup' : 'settled') : prior.runId !== runId ? 'lookup' : prior.attempts >= discoveryLimits.attempts ? 'tried_out' : 'retry_by_name';

// Whether this server can look a profile up at all, without making a call. Names only, never the token.
export function profileLookupStatus(env: NodeJS.ProcessEnv = process.env) {
  const [url, token] = [env.PROFILE_LOOKUP_MCP_URL?.trim(), env.PROFILE_LOOKUP_MCP_TOKEN?.trim()];
  if (!url || !token) return { ready: false, via: `${!url ? 'PROFILE_LOOKUP_MCP_URL' : 'PROFILE_LOOKUP_MCP_TOKEN'} is not set` };
  let given: URL;
  try {
    given = new URL(url);
  } catch {
    return { ready: false, via: 'PROFILE_LOOKUP_MCP_URL is not an address' };
  }
  // The one address this server trusts with a person's details. Anything else is refused, whatever it is.
  if (given.origin + given.pathname.replace(/\/+$/, '') !== PROFILE_MCP.url || given.search || given.hash || given.username || given.password)
    return { ready: false, via: 'PROFILE_LOOKUP_MCP_URL is not the profile lookup this server trusts' };
  const deepline = deeplineStatus(env);
  return deepline.ready ? { ready: true, via: 'the profile lookup, with personal addresses through ' + deepline.via } : { ready: true, via: 'the profile lookup. ' + deepline.via + ', so no personal address is looked up first' };
}

type Lookups = Run['lookups'] & { xProfileLookups?: number };
const open = (account: Account) => account.run.status === 'running' || account.run.status === 'queued';
const noRun = (domain: string) => new Error(`No research run is open for ${domain}. A run starts from the account page’s Research or Refresh button, and this one has already finished.`);
const plural = (count: number, one: string, many = one + 's') => `${count} ${count === 1 ? one : many}`;
const clean = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const stopped = (deps: { signal?: AbortSignal }, error: unknown) => Boolean(deps.signal?.aborted) || (error as Error)?.name === 'AbortError';
// The part of a LinkedIn profile address that names the profile.
const linkedinOf = (value: unknown) => {
  const named = clean(value).match(/linkedin\.com\/in\/([^/?#"\\\s]+)/i)?.[1];
  if (!named) return undefined;
  try {
    return decodeURIComponent(named).toLowerCase();
  } catch {
    return named.toLowerCase();
  }
};

// ---------------------------------------------------------------- A personal address to look up by
// How one provider is asked: the action's answer, as it came. Tests hand in a stand-in.
export type EmailRunner = (action: string, input: Record<string, unknown>, signal?: AbortSignal) => Promise<unknown>;
// A tool call writes the provider's answer as its result, whatever its shape. These are the fields the
// three answers carry at the top, so the answer is handed back whole and read below.
const ANSWER_FIELDS = ['profile', 'data', 'result', 'output', 'person', 'contact', 'email', 'emails', 'personal_email', 'personal_emails', 'extractedValues', 'extracted', 'status', 'status_code', 'success', 'message'];
// An atomic action has one price and the CLI refuses a credit cap on it, so none is passed.
const viaDeepline: EmailRunner = async (action, input, signal) => (await runPlay(action, input, ANSWER_FIELDS, { signal, timeoutSeconds: discoveryLimits.emailTimeoutSeconds })).output;
const CANNOT = ['cli_missing', 'not_configured', 'not_permitted', 'credits', 'play_missing'];

const likelyEmail = (value: unknown): string | undefined => {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email) || email.length > 254) return undefined;
  const [local, host] = email.split('@');
  return local.startsWith('.') || local.endsWith('.') || local.includes('..') || host.startsWith('.') || host.includes('..') ? undefined : email;
};
// The LinkedIn profiles a piece of text names.
const profilesIn = (text: string) => [...text.matchAll(/linkedin\.com\/in\/[^/?#"\\\s]+/gi)].flatMap((match) => linkedinOf(match[0]) ?? []);
// The profiles one part of an answer names, in a field's name or a value, however deep. A part that
// cannot be read names somebody unknown, who is never the person asked about.
const namedIn = (part: unknown): string[] => {
  try {
    return profilesIn(JSON.stringify(part) ?? '');
  } catch {
    return [''];
  }
};
// One part of an answer as it is read: the personal addresses in it that no profile has been named
// around yet, and the profiles it names.
type Part = { loose: string[]; named: string[] };
// Reads the addresses an answer marks as personal. With `theirs`, an address is also tied to the profiles
// named around it: the smallest part of the answer that holds the address and names any profile is the
// part the address belongs to, and `theirs` says whether those profiles are the person asked about. An
// address that belongs to a part that fails it is dropped, and no wider part can claim it back. In a
// list where some entry names a profile, an entry that names none is nobody's. An address with no
// profile named anywhere around it, in an answer that names nobody at all, is read as before.
function personalEmails(answer: unknown, theirs?: (named: string[]) => boolean): string[] {
  const [met, kept] = [new Set<string>(), new Set<string>()];
  const take = (value: unknown): string[] =>
    (Array.isArray(value) ? value : [value]).flatMap((entry) => {
      const record = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : undefined;
      const email = likelyEmail(record ? (record.email ?? record.value ?? record.address) : entry);
      if (email) met.add(email);
      return email ? [email] : record && Array.isArray(record.values) ? take(record.values) : [];
    });
  // Decides the addresses of a part that names profiles, and hands back the ones still to be decided.
  const settle = (loose: string[], named: string[], rows = false): string[] => {
    if (!theirs || !named.length) return loose;
    if (!rows && theirs(named)) for (const email of loose) kept.add(email);
    return [];
  };
  let seen = 0;
  const walk = (node: unknown, depth: number): Part => {
    // A part too deep or too large to be read is still asked which profiles it names, so that what it
    // says about whose it is counts for the addresses beside it.
    if (!node || typeof node !== 'object' || depth > 8 || ++seen > 3000) return { loose: [], named: namedIn(node) };
    const record = node as Record<string, unknown>;
    const loose: string[] = /^personal$/i.test(clean(record.type ?? record.email_type)) ? take(record) : [];
    const named: string[] = [];
    for (const [name, value] of Object.entries(record)) {
      const inner = /^personal_?emails?$/i.test(name) ? { loose: take(value), named: namedIn(value) } : walk(value, depth + 1);
      // A field named for a profile is about that profile, as an entry that states one is.
      const around = [...profilesIn(name), ...inner.named];
      loose.push(...settle(inner.loose, around));
      named.push(...around);
    }
    return { loose: settle(loose, named, Array.isArray(node)), named };
  };
  for (const email of walk(answer, 0).loose) kept.add(email);
  // In the order they were met.
  return [...met].filter((email) => kept.has(email));
}
// The addresses an answer marks as personal, wherever they sit in it: under a field named for personal
// addresses, or in an entry whose own type says personal. An address with no such mark may be a work
// address, and is not taken. This says nothing of whose they are.
export function personalEmailsIn(answer: unknown): string[] {
  return personalEmails(answer);
}
// An address that is the person's known work address, or on the company's own domain, belongs on the
// contact card and is no personal address.
const isWorkAddress = (email: string, person: Person, domain: string) => {
  const host = email.split('@')[1] ?? '';
  return email === clean(person.email?.value).toLowerCase() || host === domain || host.endsWith('.' + domain);
};
// Whether an answer names LinkedIn profiles and the one that was asked about is not among them. Such an
// answer is about somebody else, and nothing in it is this person's.
export function aboutSomeoneElse(answer: unknown, linkedin: string | undefined): boolean {
  let text = '';
  try {
    text = JSON.stringify(answer) ?? '';
  } catch {
    return true;
  }
  const named = profilesIn(text);
  return named.length > 0 && !named.some((one) => one === linkedin);
}
// The personal addresses in an answer that are the asked person's to look up by. An answer can hold more
// than one person: several rows, or a receipt that repeats the address it was asked with beside a record
// of somebody else. That the asked profile is named somewhere in it is then no reason to take an address
// from anywhere in it. So an address is taken only when every profile named in the part of the answer it
// belongs to is the one asked about. A part that names the asked profile and another beside it does not
// say whose the address is, and nothing is taken from it. An answer that names no profile at all is the
// one person's it was asked for, as the providers' plain answers are.
export function personalEmailsFor(answer: unknown, linkedin: string | undefined): string[] {
  return aboutSomeoneElse(answer, linkedin) ? [] : personalEmails(answer, (named) => named.every((one) => one === linkedin));
}

type Tried = { provider: string; outcome: 'candidate' | 'none' | 'error' | 'unavailable' };
type EmailStage = { state: 'candidate' | 'none' | 'error' | 'unavailable'; email?: string; tried: Tried[] };
// Asks the providers in turn, stopping at the first that returns a personal address. A provider that
// answers with none is a miss, one this server cannot use is unavailable, and one that failed is an
// error: with no address in hand, the stage ends as the worst of what happened, so a failure is never
// read as "this person has no personal address".
//
// `before` is what each provider ended with the last time this person was asked about. One that answered
// then, with an address or with none, is not asked and not paid again: its answer stands. One that
// failed or could not be used is asked afresh. An address a provider returned earlier is in hand only
// while this server still holds it in memory. When it does not, the stage still ends as a candidate, and
// the lookup goes on without the address instead of buying it a second time.
async function candidateEmail(person: Person, domain: string, deps: DiscoveryDeps, before: Map<string, Tried['outcome']>): Promise<EmailStage> {
  const tried: Tried[] = [];
  const run = deps.emails ?? (deeplineStatus(deps.env).ready ? viaDeepline : undefined);
  for (const stage of EMAIL_STAGES) {
    const earlier = before.get(stage.provider);
    if (earlier === 'candidate' || earlier === 'none') {
      tried.push({ provider: stage.provider, outcome: earlier });
      if (earlier === 'candidate') break;
      continue;
    }
    if (!run) {
      tried.push({ provider: stage.provider, outcome: 'unavailable' });
      continue;
    }
    try {
      const answer = await run(stage.action, stage.input(person.linkedinUrl!), deps.signal);
      // Only an address the answer ties to this person's own profile is theirs. One it leaves unsettled
      // is a miss for this provider, and the next is asked.
      const email = personalEmailsFor(answer, linkedinOf(person.linkedinUrl)).find((candidate) => !isWorkAddress(candidate, person, domain));
      tried.push({ provider: stage.provider, outcome: email ? 'candidate' : 'none' });
      if (email) return { state: 'candidate', email, tried };
    } catch (error) {
      if (stopped(deps, error)) throw error;
      // What the provider or the CLI said is not repeated: it is not ours to show, and it may quote the request.
      tried.push({ provider: stage.provider, outcome: error instanceof ProviderError && CANNOT.includes(error.code) ? 'unavailable' : 'error' });
    }
  }
  const has = (outcome: Tried['outcome']) => tried.some((one) => one.outcome === outcome);
  return { state: has('candidate') ? 'candidate' : has('error') ? 'error' : has('unavailable') ? 'unavailable' : 'none', tried };
}

// ---------------------------------------------------------------- The lookup
// One exchange with the lookup server, in the Model Context Protocol's HTTP form: a JSON-RPC request
// posted to the one address, answered as JSON or as a short event stream. What went wrong is kept as a
// word of our own. The server's text is never passed on, since it can repeat what it was sent.
type Session = { url: string; token: string; id?: string; version?: string; http: typeof fetch; signal?: AbortSignal };
type Rpc = { ok: true; result: any } | { ok: false; transient: boolean; why: 'refused' | 'redirected' | 'not_offered' | 'http' | 'unreachable' | 'timeout' | 'unreadable' | 'rpc' };
async function post(session: Session, body: Record<string, unknown>): Promise<Rpc> {
  try {
    const limit = AbortSignal.timeout(PROFILE_MCP.timeoutMs);
    const response = await session.http(session.url, {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + session.token,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...(session.id ? { 'mcp-session-id': session.id } : {}),
        ...(session.version ? { 'mcp-protocol-version': session.version } : {}),
      },
      body: JSON.stringify(body),
      // A redirect is not followed: the token and the person's details would go wherever it pointed.
      redirect: 'manual',
      signal: session.signal ? AbortSignal.any([session.signal, limit]) : limit,
    });
    const { status } = response;
    if (status === 401 || status === 403) return { ok: false, transient: false, why: 'refused' };
    if (status >= 300 && status < 400) return { ok: false, transient: false, why: 'redirected' };
    if (!response.ok) return { ok: false, transient: status === 408 || status === 429 || status >= 500, why: 'http' };
    session.id = response.headers.get('mcp-session-id') ?? session.id;
    // A notification is acknowledged with no body.
    if (!('id' in body)) return { ok: true, result: undefined };
    const text = await response.text();
    const messages: any[] = [];
    for (const piece of (response.headers.get('content-type') ?? '').includes('text/event-stream') ? text.split(/\r?\n/).flatMap((line) => (line.startsWith('data:') ? [line.slice(5)] : [])) : [text]) {
      try {
        messages.push(JSON.parse(piece));
      } catch {
        // Not a message. Another line may be.
      }
    }
    const answer = messages.findLast((message) => message && message.id === body.id) ?? messages.at(-1);
    if (!answer || typeof answer !== 'object') return { ok: false, transient: false, why: 'unreadable' };
    if (answer.error) return { ok: false, transient: false, why: answer.error.code === -32601 || answer.error.code === -32602 ? 'not_offered' : 'rpc' };
    return { ok: true, result: answer.result };
  } catch (error) {
    if (session.signal?.aborted) throw error;
    return { ok: false, transient: true, why: (error as Error)?.name === 'TimeoutError' ? 'timeout' : 'unreachable' };
  }
}
// Opens the exchange the protocol asks for before a tool is called.
async function openSession(session: Session): Promise<Rpc> {
  const hello = await post(session, { jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: PROFILE_MCP.protocol, capabilities: {}, clientInfo: { name: 'account-research', version: '1' } } });
  if (!hello.ok) return hello;
  session.version = clean(hello.result?.protocolVersion) || PROFILE_MCP.protocol;
  await post(session, { jsonrpc: '2.0', method: 'notifications/initialized' });
  return hello;
}

// What the lookup said about one person, reduced to what this server acts on. Nothing else of its answer
// is kept. `flags` are the lookup's own cautions about the record it used, and `reason` why it found
// nobody. Each outcome is a member of its own, so a check for one leaves the others.
export const LOOKUP_FLAGS = ['employer_conflict', 'name_partial', 'email_not_matched', 'email_set_aside'] as const;
export type LookupFlag = (typeof LOOKUP_FLAGS)[number];
const NO_MATCH_REASONS = ['no_index_record', 'identity_not_corroborated', 'no_x_profile_in_record'] as const;
type NoMatchReason = (typeof NO_MATCH_REASONS)[number];
type Looked =
  // `anchored` is the lookup's own word that the record it used is the person's, in full (lookupTie).
  // Nothing else of what the lookup says about its match is acted on.
  | { outcome: 'candidate'; handle: string; hints: string[]; flags: LookupFlag[]; anchored: boolean }
  | { outcome: 'no_match'; reason?: NoMatchReason; flags: LookupFlag[] }
  | { outcome: 'ambiguous'; flags: LookupFlag[] }
  // `refused` is a request the lookup will not take as it stands, which asking again does not change.
  // `down` is the lookup saying it cannot answer anybody for now.
  | { outcome: 'error'; transient: boolean; refused?: true; down?: true };
// The lookup's answer to one call. The tool returns two pieces of text: a summary in plain words, and
// then its result as JSON. Only the JSON is read, and the summary never is: it is prose, and it can name
// a handle. The result is taken from `structuredContent` when a server sends one, and otherwise from the
// one piece of text that is a JSON object with a status. None, or more than one, is no answer.
function lookupResult(result: any): Record<string, any> | undefined {
  const answer = (value: unknown): value is Record<string, any> => Boolean(value) && typeof value === 'object' && !Array.isArray(value) && typeof (value as { status?: unknown }).status === 'string';
  if (answer(result.structuredContent)) return result.structuredContent;
  const found: Record<string, any>[] = [];
  for (const part of Array.isArray(result.content) ? result.content : []) {
    if (part?.type !== 'text' || typeof part.text !== 'string' || part.text.length > 200_000) continue;
    try {
      const parsed: unknown = JSON.parse(part.text);
      if (answer(parsed)) found.push(parsed);
    } catch {
      // Prose, such as the summary. Not the result.
    }
  }
  return found.length === 1 ? found[0] : undefined;
}
// Reads the result by its own contract: `status` is found, no_match, ambiguous, unavailable or
// invalid_request, `candidates` are the X accounts as `{ handle, url }`, `retryable` says whether asking
// again could help, and `flags` are cautions. Whatever the lookup makes of its own match, one account is
// a candidate and no more. Anything that does not fit the contract is an answer this server cannot read:
// a status it does not know, "found" with no account, an entry that is not an X handle, or an address
// that is not that handle's own. Nothing is guessed from an answer that does not fit.
export function readLookup(result: any): Looked {
  if (!result || typeof result !== 'object') return { outcome: 'error', transient: false };
  const payload = lookupResult(result);
  // A failed call with nothing readable in it may be a passing fault. One that says so is taken at its word.
  if (result.isError) return { outcome: 'error', transient: payload ? payload.retryable === true : true };
  if (!payload) return { outcome: 'error', transient: false };
  const flags = LOOKUP_FLAGS.filter((flag) => Array.isArray(payload.flags) && payload.flags.includes(flag));
  if (payload.status === 'unavailable') return { outcome: 'error', transient: payload.retryable === true, down: true };
  if (payload.status === 'invalid_request') return { outcome: 'error', transient: false, refused: true };
  if (payload.status === 'no_match') return { outcome: 'no_match', ...(NO_MATCH_REASONS.includes(payload.reason) ? { reason: payload.reason as NoMatchReason } : {}), flags };
  if (payload.status !== 'found' && payload.status !== 'ambiguous') return { outcome: 'error', transient: false };
  const listed: unknown[] = Array.isArray(payload.candidates) ? payload.candidates : [];
  const handles = new Map<string, string>();
  for (const entry of listed) {
    const record = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {};
    const handle = xHandle(record.handle);
    const url: unknown = record.url;
    const theirs = url === undefined || (typeof url === 'string' && profileHandle(url)?.toLowerCase() === handle?.toLowerCase());
    if (!handle || !theirs) return { outcome: 'error', transient: false };
    handles.set(handle.toLowerCase(), handle);
  }
  if (payload.status === 'ambiguous' || handles.size > 1) return { outcome: 'ambiguous', flags };
  // "Found" with nobody in it is not a contract answer.
  if (handles.size !== 1) return { outcome: 'error', transient: false };
  // The tie is the address, and it has to be the one this server asked with. A record matched by name
  // and company, a name that only partly agrees, or any caution the lookup raised about the record it
  // used, is not a tie: the candidate then goes to the public check like any other.
  return { outcome: 'candidate', handle: [...handles.values()][0], hints: [], flags, anchored: lookupTie(payload) };
}
// The words of the lookup's contract for the record's employer and for the address it was given that
// leave a tie standing: the ones that agree, and the ones that say nothing either way. Its other words
// do not: `mismatch` and `not_matched` are contradictions, and `set_aside` is a lookup that had to drop
// the address because it led to somebody else.
const EMPLOYER_OK = ['current', 'past', 'not_in_record', 'not_provided'];
const EMAIL_OK = ['matched', 'unknown', 'not_provided'];
// Whether one of those two optional words leaves the tie standing. Absent or null is nothing said. Any
// other value has to be one of the words above: a contradiction, a word this server does not know, and
// anything that is not a word at all are refused, whatever the list of cautions says.
const leavesTie = (word: unknown, ok: string[]) => word === undefined || word === null || (typeof word === 'string' && ok.includes(word));
// Whether the lookup's result, as it came, ties its one account to the person asked about. Four things
// make the tie, and each has to be stated and be the word that ties. One that is absent, null, of
// another type or any other word is no tie, and nothing is read into it:
//   status       found
//   candidates   a list of exactly one entry. Two entries are two accounts even when they agree
//   flags        a list, and empty. No list is not “no caution”, and neither is a list holding a caution
//                this server has no name for, or anything that is not a caution's name
//   identity     the record was matched by the LinkedIn address (`anchor` and `linkedin`), and by the
//                full name
// Those four are sufficient, by the lookup's own contract. What it says beside them of the employer
// (`companyDomain`) and of the address it was given (`email`) does not make the tie and is not asked
// for: absent or null, the tie stands. When either is stated it has to be one of the contract's words
// that agree or say nothing (EMPLOYER_OK, EMAIL_OK). A record that names no employer, a request that
// gave none, a past employer, an address it could not place or was not given: each is neutral, and so
// is it when a personal address was sent with the request. A contradiction, an address the lookup set
// aside, a word this server does not know and a value that is no word stop the tie, also when the
// list of cautions is empty: the handle goes to the public check, as it would have with the caution.
// This reads the fields of the lookup's contract as its answers carry them. It is exported for tests.
export function lookupTie(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  const result = payload as Record<string, unknown>;
  if (result.status !== LOOKUP_MATCH.status) return false;
  if (!Array.isArray(result.candidates) || result.candidates.length !== LOOKUP_MATCH.candidates) return false;
  if (!Array.isArray(result.flags) || result.flags.length !== 0) return false;
  const identity = result.identity;
  if (!identity || typeof identity !== 'object' || Array.isArray(identity)) return false;
  const said = identity as Record<string, unknown>;
  if (said.anchor !== LOOKUP_MATCH.anchor || said.linkedin !== LOOKUP_MATCH.linkedin || said.name !== LOOKUP_MATCH.name) return false;
  return leavesTie(said.companyDomain, EMPLOYER_OK) && leavesTie(said.email, EMAIL_OK);
}
async function lookUp(session: Session, id: number, args: Record<string, string>, sleep: (ms: number) => Promise<unknown>): Promise<Looked> {
  for (let attempt = 1; ; attempt++) {
    const answer = await post(session, { jsonrpc: '2.0', id, method: 'tools/call', params: { name: PROFILE_MCP.tool, arguments: args } });
    const looked: Looked = answer.ok ? readLookup(answer.result) : { outcome: 'error', transient: answer.transient };
    if (looked.outcome !== 'error' || !looked.transient || attempt >= PROFILE_MCP.attempts) return looked;
    await sleep(1000 * attempt);
  }
}

// ---------------------------------------------------------------- The anchor
// What the corroboration module is handed, in private: one person the account holds, the company, and
// the profile the lookup suggested for them. It answers whether an independent public page ties that
// handle to that person, and which page. It is given no address and no provider's answer. It is asked
// only about people who have no verified handle: for the others, the handle they have is the check.
export type XCandidate = { person: { key: string; name: string; title?: string; linkedinUrl: string }; company: { domain: string; name?: string }; handle: string; profileUrl: string; hints: string[] };
// `kind` names the sort of page in a word or two, `url` is the page, and `shown` the words on it that
// make the tie. `transient` on a refusal means the check did not finish and may be asked again.
export type Corroboration = { verified: true; anchor: { kind: string; url: string; shown: string } } | { verified: false; reason?: string; transient?: boolean };
export type Corroborator = (candidate: XCandidate, deps: SignalDeps) => Promise<Corroboration>;
export type DiscoveryDeps = SignalDeps & { env?: NodeJS.ProcessEnv; emails?: EmailRunner; corroborate?: Corroborator; sleep?: (ms: number) => Promise<unknown> };

// ---------------------------------------------------------------- One person
// Addresses, held on the server that looked them up for as long as a pass lasts, so that a second try at
// a later step has the address the first one found. Nothing here is ever written anywhere.
const held = new Map<string, { at: number; email: string }>();
const SENTENCES: Record<XDiscovery['outcome'], string> = {
  verified: 'A profile lookup suggested an X handle, and an independent public page confirms it is theirs.',
  confirmed_existing: 'They already had a verified X handle, and a separate profile lookup suggested the same one.',
  kept_existing: 'They already had a verified X handle, which stands.',
  candidate_unconfirmed: 'A profile lookup suggested an X profile, and nothing independent and public ties it to them, so it is not used.',
  awaiting_corroboration: 'A profile lookup suggested an X profile, and the check that could confirm it did not finish.',
  no_match: 'A profile lookup found no professional X profile for them.',
  ambiguous: 'A profile lookup found more than one X profile that could be theirs, and nothing tells them apart.',
  no_linkedin: 'The account holds no LinkedIn address for them, so no lookup could be made.',
  lookup_error: 'The profile lookup did not finish.',
};
// What is said in place of the plain `verified` sentence, when the handle stands on the lookup itself.
const HELD_ON_A_LOOKUP = 'A profile lookup answered with their X handle, from a record carrying the LinkedIn address the account holds for them and their full name.';
const UNFINISHED = ' The search for an address to look up by did not finish, so this is tried again.';
// What is said in place of an outcome that rested on a provider's profile being a verified handle.
const HELD_ON_A_PROFILE =
  'The X handle held for them rests on a provider’s profile alone, and nothing independent and public ties it to them, so it is not used. A lookup that suggests the same handle is a second index and not a confirmation.';
// What the lookup added about the record it used, in words of this server's own.
const NO_MATCH: Record<NoMatchReason, string> = {
  no_index_record: ' The index it asks holds no record for them.',
  identity_not_corroborated: ' The record it found could not be tied to them.',
  no_x_profile_in_record: ' Their record states no X account.',
};
const CAUTIONS: Record<LookupFlag, string> = {
  employer_conflict: ' The record names a different employer.',
  name_partial: ' The record carries only part of their name.',
  email_not_matched: ' The address found for them is not one the record carries.',
  email_set_aside: ' The address found for them did not lead to their record, and the lookup went on without it.',
};
// What is added when a handle held on an earlier answer of this lookup is no longer tied by it.
const WITHDRAWN = ' A handle held for them on an earlier answer of this lookup is no longer tied to them by it. It is a candidate again, and is not used unless a public page confirms it.';
// What is said in place of a `verified` outcome whose handle no longer stands: the tie was a lookup's,
// and it is read against the account each time (lib/x-authorship.ts).
const NO_LONGER_TIED =
  'A profile lookup answered with an X handle for them, and what tied it to them no longer holds: the name or the LinkedIn address the account holds for them has changed, a later answer said otherwise, or the tie was saved with less than is asked of one now. The handle is a candidate and is not used unless a public page confirms it.';
const CHANGED_MEANWHILE = ' What the account holds for them changed while the lookup was out, so its answer is not kept and the lookup is made again.';
const CONTESTED = ' An earlier lookup gave the same handle to somebody else on this account, so it is nobody’s until a public page says whose it is.';
// `candidate` is a handle to save with its evidence. `withdraw` are handles held for this person on an
// earlier answer of the lookup which this answer no longer ties to them. Neither is part of the outcome
// that is saved.
type Settled = Omit<XDiscovery, 'runId' | 'at' | 'attempts'> & { candidate?: XHandleCandidate; withdraw?: string[] };
// The handles already verified as one person's, by what they stand on: `firm` on a public page this
// server read, `byLookup` on an earlier answer of this lookup alone.
type Holding = { firm: string[]; byLookup: string[] };
// `own` are the handles already verified as this person's. `prior` is how their last lookup ended, when
// it is still to be built on: what each provider answered then is not asked for again.
async function discoverOne(account: Account, person: Person, own: Holding, prior: XDiscovery | undefined, session: Session, id: number, deps: DiscoveryDeps): Promise<Settled> {
  const end = (outcome: XDiscovery['outcome'], email: EmailStage | undefined, settled: boolean, more = ''): Settled => ({
    key: person.key,
    outcome,
    email: email?.state ?? 'not_asked',
    tried: (email?.tried ?? []).map((one) => `${one.provider}: ${one.outcome}`),
    settled,
    detail: SENTENCES[outcome] + more,
  });
  const linkedin = clean(person.linkedinUrl);
  if (!linkedinOf(linkedin)) return end('no_linkedin', undefined, true);
  const { domain } = account;
  const key = domain + ' ' + person.key;
  const before = new Map((prior?.tried ?? []).map((entry) => entry.split(': ') as [string, Tried['outcome']]));
  const email = await candidateEmail(person, domain, deps, before);
  for (const [name, entry] of held) if (Date.now() - entry.at > discoveryLimits.heldMs || held.size > 200) held.delete(name);
  if (email.email) held.set(key, { at: Date.now(), email: email.email });
  const address = email.email ?? (email.state === 'candidate' ? held.get(key)?.email : undefined);
  // A stage that did not finish leaves the lookup open, so it is taken up again and never read as an answer.
  const unfinished = email.state === 'error' || email.state === 'unavailable';

  const looked = await lookUp(session, id, { expected_name: person.name, linkedin_url: linkedin, company_domain: domain, ...(address ? { email: address } : {}) }, deps.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms))));
  // The lookup's cautions about the record it used are kept with the outcome, as words of our own.
  const flags = looked.outcome === 'error' ? [] : looked.flags;
  const company = { domain, name: account.identity.name };
  // What this answer ties to the person, when it ties anything. The lookup's own word comes first
  // (lookupTie), and whether a personal address was sent with the request has no part in it. Then the
  // handle with its evidence has to pass the very rule every reader holds a saved one to, against this
  // person as the account holds them (lib/x-authorship.ts), so nothing is saved here that would not be
  // read as a tie.
  const tieOf = (handle: string): XHandleCandidate => ({ handle, owner: 'person', person: person.name, evidence: { kind: 'lookup', person: person.key, linkedinUrl: linkedin, name: person.name, handle, match: { ...LOOKUP_MATCH, flags: [] } } });
  const offered = looked.outcome === 'candidate' && looked.anchored && !companyLike(looked.handle, company) ? tieOf(looked.handle) : undefined;
  const answered = offered && standingOf(offered, account.people) === 'lookup' ? offered : undefined;
  // A handle held on an earlier answer of this lookup is held to this one. Tied again, it stands on the
  // new answer. Any other answer the lookup finished withdraws it. One that did not finish says nothing.
  // The same handle is the same whatever the case it is written in, and the one the account holds keeps
  // the spelling it is held under, as a handle a page confirms does when the lookup suggests it again.
  const again = answered ? own.byLookup.find((handle) => handle.toLowerCase() === answered.handle.toLowerCase()) : undefined;
  const tied = answered && again ? tieOf(again) : answered;
  const withdraw = looked.outcome === 'error' ? [] : own.byLookup.filter((handle) => handle !== again);
  // The lookup's cautions and what was withdrawn go with the outcome. A handle that is withdrawn and
  // confirmed by a public page in the same breath is not said to be a candidate.
  const noted = (settled: Settled): Settled => {
    const lapsed = withdraw.filter((handle) => handle.toLowerCase() !== settled.candidate?.handle.toLowerCase());
    return { ...settled, ...(flags.length ? { flags } : {}), ...(withdraw.length ? { withdraw } : {}), detail: settled.detail + flags.map((flag) => CAUTIONS[flag]).join('') + (lapsed.length ? WITHDRAWN : '') };
  };
  const rest = unfinished ? UNFINISHED : '';
  // A person who already has a handle that a public page confirms keeps it whatever the lookup says. The
  // handle they have is the independent check on what the lookup suggests: the same handle confirms it,
  // and anything else the lookup returns is dropped. A handle held on the lookup alone is no such check.
  // It is kept through a lookup that did not finish, and otherwise goes by what this answer ties.
  const kept = own.firm.length ? own.firm : looked.outcome === 'error' ? own.byLookup : [];
  if (kept.length) {
    const same = looked.outcome === 'candidate' ? kept.find((handle) => handle.toLowerCase() === looked.handle.toLowerCase()) : undefined;
    if (same) return noted({ ...end('confirmed_existing', email, !unfinished, rest), handle: same });
    const said =
      looked.outcome === 'error'
        ? ' The separate profile lookup did not finish.'
        : looked.outcome === 'candidate'
          ? ' A separate profile lookup suggested a different profile, which is not used.'
          : looked.outcome === 'ambiguous'
            ? ' A separate profile lookup found more than one profile, and none is used.'
            : ' A separate profile lookup found no other profile.';
    // A request the lookup will not take is not worth making again. Any other failure is.
    const failed = looked.outcome === 'error' && !looked.refused;
    return noted(end('kept_existing', email, !unfinished && !failed, said + rest));
  }
  if (looked.outcome === 'error')
    return looked.refused
      ? end('lookup_error', email, true, ' The lookup would not take the request as it stands for them, so it is not made again.')
      : end('lookup_error', email, false, looked.transient ? ' It can be asked again.' : looked.down ? ' The lookup says it cannot answer until it is put right on its side.' : ' It answered in a way this server could not read.');
  if (looked.outcome === 'ambiguous') return noted(end('ambiguous', email, !unfinished, rest));
  if (looked.outcome === 'no_match') return noted(end('no_match', email, !unfinished, (looked.reason ? NO_MATCH[looked.reason] : '') + rest));
  if (companyLike(looked.handle, company)) return noted(end('candidate_unconfirmed', email, true, ' The profile it suggested is the company’s own account.'));

  // The lookup answered from a record tied to this person by the address the account holds for them.
  // That is the independent thing, and the handle stands on it without a public page (lib/x-authorship.ts).
  if (tied) return noted({ ...end('verified', email, true), handle: tied.handle, detail: HELD_ON_A_LOOKUP, candidate: tied });

  // The candidate is handed to the one check that can make it more than a candidate.
  if (!deps.corroborate) return noted(end('awaiting_corroboration', email, false, ' This server has no check that could confirm it yet.'));
  let said: Corroboration;
  try {
    said = await deps.corroborate({ person: { key: person.key, name: person.name, ...(person.title ? { title: person.title } : {}), linkedinUrl: linkedin }, company: { domain, ...(account.identity.name ? { name: account.identity.name } : {}) }, handle: looked.handle, profileUrl: 'https://x.com/' + looked.handle, hints: looked.hints }, deps);
  } catch (error) {
    if (stopped(deps, error)) throw error;
    return noted(end('awaiting_corroboration', email, false));
  }
  if (!said?.verified) return noted(said?.transient ? end('awaiting_corroboration', email, false) : end('candidate_unconfirmed', email, !unfinished, rest));
  const page = publicUrl(said.anchor?.url);
  const [kind, shown] = [clean(said.anchor?.kind).slice(0, 40), clean(said.anchor?.shown).slice(0, 240)];
  // An anchor is a public page of its own. The lookup's own address is not one.
  if (!page.ok || !kind || !shown || page.url.origin === new URL(PROFILE_MCP.url).origin) return noted(end('candidate_unconfirmed', email, true, ' The check named no public page that ties it to them.'));
  return noted({ ...end('verified', email, true), handle: looked.handle, candidate: { handle: looked.handle, owner: 'person', person: person.name, evidence: { kind: 'anchor', url: page.url.href, anchor: kind, shown, person: person.key } } });
}

// ---------------------------------------------------------------- Everybody
export type DiscoveryQuery = { retry?: string[] };
// How one person's lookup stands, for the caller. `handle` is their verified handle, when they have one.
// `email` is how the search for an address to look up by ended. `next` says what a further call would do:
// nothing for an outcome that stands, a lookup that this or the next call makes by itself, or a retry
// that is made only when the person is named in `retry`.
type Standing = { key: string; name: string; outcome: XDiscovery['outcome'] | 'not_looked_up'; email: XDiscovery['email']; detail: string; handle?: string; next: 'none' | 'retry_by_name' | 'lookup' };
// Looks every published person up once: those with a verified handle and those without. It asks about
// whoever has not been asked, whoever an earlier run left unfinished, and anyone named in `retry` whose
// lookup in this run did not finish, and returns how it stands for everybody. A handle appears in the
// answer only when it is verified.
export async function discoverGroupProfiles(domain: string, input: DiscoveryQuery, deps: DiscoveryDeps) {
  const account = await readAccount(domain);
  if (!account || !open(account)) throw noRun(domain);
  const env = deps.env ?? process.env;
  const allowed = discoveryAllowance(env);
  const used = (record: Account) => (record.run.lookups as Lookups).xProfileLookups ?? 0;
  const retry = new Set((Array.isArray(input.retry) ? input.retry : []).map((key) => String(key).trim()));
  const everyone = (record: Account) => Object.values(record.people).filter((person) => person.publishedAt);
  // The handles already verified as each person's own: the ones that stand on a page this server read.
  // A handle held only as a provider's candidate is not among them, so it is no check on what the lookup
  // suggests, and the lookup suggesting the same one does not confirm it.
  const holdings = (record: Account) => {
    const own = new Map<string, string[]>();
    for (const entry of verifiedHandles(record)) {
      const key = entry.owner === 'person' ? handleOwner(record, entry).key : undefined;
      if (key) own.set(key, [...(own.get(key) ?? []), entry.handle]);
    }
    return own;
  };
  const latest = (record: Account) => new Map((xState(record).discovery ?? []).map((entry) => [entry.key, entry]));
  const stale = (prior: XDiscovery) => discoveryStale(prior);
  // Who a call asks about. Nobody whose lookup settled within the month. Anybody an earlier run left
  // unfinished, so a provider that failed once does not leave a person unasked for good. And within a
  // run, a person whose lookup did not finish only when they are named, and only so many times.
  const due = (record: Account, person: Person, prior: XDiscovery | undefined) => {
    const step = discoveryStep(prior, record.run.id);
    return step === 'lookup' || (step === 'retry_by_name' && retry.has(person.key));
  };
  const standing = (record: Account, person: Person, prior: XDiscovery | undefined, own: string[]): Standing => {
    const handle = own[0] ? { handle: own[0] } : {};
    if (!prior) return { key: person.key, name: person.name, outcome: 'not_looked_up', email: 'not_asked', detail: own.length ? 'They have a verified X handle. The separate lookup has not been made for them yet.' : 'No profile lookup has been made for them.', ...handle, next: 'lookup' };
    const step = discoveryStep(prior, record.run.id);
    // An outcome saved when a provider's profile still counted as a verified handle says they had one.
    // They do not: what they hold is a candidate. The outcome is read as that, and nothing is bought again
    // for it, since the lookup was made. The public check is what can confirm the candidate.
    const lapsed = !own.length && (prior.outcome === 'confirmed_existing' || prior.outcome === 'kept_existing');
    // An outcome that says a handle was verified, for somebody who holds none that stands, was a
    // lookup's tie that no longer holds: the person's name or address changed, a later answer withdrew
    // it, or it was saved with less than the rule asks. It is read as the candidate it now is. Nothing
    // is bought again for it either: the public check is what can confirm it, at no provider's cost.
    const undone = !own.length && prior.outcome === 'verified';
    return {
      key: person.key,
      name: person.name,
      outcome: lapsed || undone ? 'candidate_unconfirmed' : prior.outcome,
      email: prior.email,
      detail: (lapsed ? HELD_ON_A_PROFILE : undone ? NO_LONGER_TIED : prior.detail) + (step === 'tried_out' ? ' It has been tried as often as it will be in this run.' : ''),
      ...handle,
      next: step === 'settled' || step === 'tried_out' ? 'none' : step,
    };
  };
  // The published people who hold a verified handle that no survey of this run has asked for. A handle
  // verified by this call is read by nothing until a survey is made, and this call makes none: it has
  // the lookup's permissions and allowance, and the search has its own. So they are named for the caller,
  // on a server that can search X at all.
  const unread = (record: Account) => {
    if (!xSearchStatus(env).ready) return [];
    const { read, unconfirmed } = surveyedHandles(record);
    const own = holdings(record);
    return everyone(record)
      .filter((person) => {
        const handles = (own.get(person.key) ?? []).map((handle) => handle.toLowerCase());
        return handles.length > 0 && !handles.some((handle) => read.has(handle) || unconfirmed.has(handle));
      })
      .map((person) => ({ key: person.key, name: person.name }));
  };
  const report = (record: Account, status: 'done' | 'nothing_to_do' | 'unavailable' | 'in_progress', note: string, more: Record<string, unknown> = {}) => {
    const toSurvey = unread(record);
    return {
      status,
      people: everyone(record).map((person) => standing(record, person, latest(record).get(person.key), holdings(record).get(person.key) ?? [])),
      allowance: { allowed, used: used(record) },
      note:
        note +
        (toSurvey.length
          ? ` \`toSurvey\` names ${plural(toSurvey.length, 'person', 'people')} with a verified handle whose posts no survey of this run has read. Call search_x_posts with no \`query\` next, before any further question: a search request is kept for each of them until then.`
          : ''),
      ...(toSurvey.length ? { toSurvey } : {}),
      ...more,
    };
  };
  const who = (record: Account) => everyone(record).filter((person) => due(record, person, latest(record).get(person.key)));
  const NOBODY_LEFT = 'Everybody published has been looked up, and nothing was asked or paid for by this call. A person marked `retry_by_name` is tried again only when their key is given in `retry`.';
  // With nobody due on the record as it was read, or no lookup to ask, the call ends here and writes nothing.
  if (!who(account).length) return report(account, 'nothing_to_do', NOBODY_LEFT);
  const status = profileLookupStatus(env);
  if (!status.ready) return report(account, 'unavailable', `The profile lookup is not set up on this server: ${status.via}. Nobody was looked up, which says nothing about whether they are on X.`);

  // One round at a time for an account, and only as many people as the run allows. The round takes its
  // place under a name of its own, and who it asks about is decided there, on the record as it is at that
  // moment: the copy read above can be older than a round that has finished since.
  const runId = account.run.id;
  const by = randomUUID();
  // Set afresh each time the change is applied, as any change that reports to its caller must be.
  const out: { claim: 'taken' | 'running' | 'spent' | 'nobody'; asked: string[] } = { claim: 'nobody', asked: [] };
  const claimed = await updateAccount(domain, (a) => {
    if (!open(a) || a.run.id !== runId) throw noRun(domain);
    const state = ensureXState(a);
    const lookups = a.run.lookups as Lookups;
    const wanted = who(a);
    const room = Math.min(wanted.length, allowed - (lookups.xProfileLookups ?? 0));
    out.asked = [];
    out.claim = !wanted.length ? 'nobody' : state.discovering && Date.now() - Date.parse(state.discovering.at) < discoveryLimits.claimMs ? 'running' : room <= 0 ? 'spent' : 'taken';
    if (out.claim !== 'taken') return false;
    out.asked = wanted.slice(0, room).map((person) => person.key);
    lookups.xProfileLookups = (lookups.xProfileLookups ?? 0) + room;
    state.discovering = { runId, at: now(), by };
  });
  if (out.claim === 'nobody') return report(claimed, 'nothing_to_do', NOBODY_LEFT);
  if (out.claim === 'running') return report(claimed, 'in_progress', 'A round of lookups is already under way for this account. Call again in a few minutes for how it ended.');
  if (out.claim === 'spent') return report(claimed, 'nothing_to_do', `This run allows lookups for ${plural(allowed, 'person', 'people')} and has made them. The rest wait for the next run.`);
  const asked = out.asked.flatMap((key) => claimed.people[key] ?? []);
  // Gives the place up, when it is still this round's. A place another round took over is that round's,
  // and clearing it would let a third round start beside the one at work.
  const release = () =>
    updateAccount(domain, (a) => {
      const state = ensureXState(a);
      if (state.discovering?.by !== by) return false;
      state.discovering = undefined;
    });
  // Renews the place, and says whether this round still holds it.
  const renew = async () => {
    // Set afresh each time the change is applied.
    const still = { mine: false };
    await updateAccount(domain, (a) => {
      const place = ensureXState(a).discovering;
      still.mine = place?.by === by;
      if (!place || !still.mine) return false;
      place.at = now();
    });
    return still.mine;
  };
  const done = await startStep(domain, `Look up ${plural(asked.length, 'buying-group person', 'buying-group people')} for a professional X profile`, DISCOVERY_SOURCE).catch(async (error) => {
    await release().catch(() => {});
    throw error;
  });
  // A batch can take longer than a place lasts, so the place is also renewed on a timer while the round
  // works. A renewal that fails is left to the next one.
  const beat = setInterval(() => void renew().catch(() => undefined), discoveryLimits.beatMs);
  try {
    const session: Session = { url: PROFILE_MCP.url, token: env.PROFILE_LOOKUP_MCP_TOKEN!.trim(), http: deps.http ?? fetch, signal: deps.signal };
    const hello = await openSession(session);
    // Whose handles stand, and what each person's last lookup left, as the record had them when the
    // place was taken.
    const own = holdings(claimed);
    // Which of those handles stand on an earlier answer of this lookup alone, and which on a public page.
    const onLookup = new Set(verifiedHandles(claimed).filter((entry) => handleStanding(claimed, entry) === 'lookup').map((entry) => entry.handle.toLowerCase()));
    const holdingOf = (person: Person): Holding => {
      const handles = own.get(person.key) ?? [];
      return { firm: handles.filter((handle) => !onLookup.has(handle.toLowerCase())), byLookup: handles.filter((handle) => onLookup.has(handle.toLowerCase())) };
    };
    // What a person's last lookup left to build on. One that settled and went stale starts afresh.
    const earlier = (person: Person) => {
      const prior = latest(claimed).get(person.key);
      return prior && !stale(prior) ? prior : undefined;
    };
    const results: Settled[] = [];
    if (!hello.ok) {
      // Nothing is bought for a lookup that cannot be asked, and what was already learned is kept.
      const why = hello.why === 'refused' ? ' The lookup refused this server’s token. Check PROFILE_LOOKUP_MCP_TOKEN.' : hello.why === 'redirected' ? ' The lookup answered with a redirect, which this server does not follow.' : ' The lookup could not be reached.';
      for (const person of asked) {
        const [prior, holds] = [earlier(person), own.has(person.key)];
        results.push({ key: person.key, outcome: holds ? 'kept_existing' : 'lookup_error', email: prior?.email ?? 'not_asked', tried: prior?.tried ?? [], settled: false, detail: (holds ? SENTENCES.kept_existing + ' The separate profile lookup did not finish.' : SENTENCES.lookup_error) + why });
      }
    } else {
      for (let start = 0; start < asked.length; start += discoveryLimits.together) {
        // Before each further batch the round makes sure the place is still its own. One that lost it
        // asks about nobody else: whoever took the place is asking about the same people.
        if (start > 0 && !(await renew())) break;
        results.push(...(await Promise.all(asked.slice(start, start + discoveryLimits.together).map((person, index) => discoverOne(claimed, person, holdingOf(person), earlier(person), session, start + index + 1, deps)))));
      }
    }
    // A profile suggested for more than one person is nobody's: a result can only ever be its own member's.
    const suggested = results.flatMap((result) => (result.candidate ? [result.candidate.handle.toLowerCase()] : []));
    // That holds for a lookup's tie as for a page: one index that gives one handle to two people has tied
    // it to neither, so a tie either of them held on an earlier answer is withdrawn with it.
    for (const result of results) {
      const shared = result.candidate && suggested.filter((handle) => handle === result.candidate!.handle.toLowerCase()).length > 1 ? result.candidate : undefined;
      if (!shared) continue;
      Object.assign(result, {
        candidate: undefined,
        handle: undefined,
        outcome: 'candidate_unconfirmed',
        settled: true,
        detail: SENTENCES.candidate_unconfirmed + ' The same profile was suggested for more than one person.',
        ...(shared.evidence.kind === 'lookup' ? { withdraw: [...(result.withdraw ?? []), shared.handle] } : {}),
      });
    }
    // Set afresh each time the change is applied, as any change that reports to its caller must be.
    const kept: { refused: { handle: string; reason: string; contested?: true }[]; unsound: string[]; mine: boolean } = { refused: [], unsound: [], mine: false };
    const after = await updateAccount(domain, (a) => {
      const state = ensureXState(a);
      kept.refused = [];
      kept.unsound = [];
      kept.mine = state.discovering?.by === by;
      // Only the round that still holds the place writes. One that lost it was held up for longer than a
      // place lasts, and the round that took it over asked about the same people: its handles and
      // outcomes are the later ones, and its place is its own to give up.
      if (!kept.mine) return false;
      // What a later answer no longer ties is withdrawn first, for the person it was held for and only
      // while it is still held on a lookup. A handle a public page has come to confirm is left alone.
      for (const result of results) for (const handle of result.withdraw ?? []) withdrawLookup(a, handle, result.key, 'answer_changed');
      // A lookup's tie was worked out on the record as it was when the round began. It is saved only if
      // it is still a tie on the record as it is now: the person can have been renamed, or given another
      // LinkedIn address, while the lookup was out. One that is not is kept nowhere, as a handle that was
      // never confirmed is kept nowhere.
      const sound: XHandleCandidate[] = [];
      for (const result of results) {
        if (!result.candidate) continue;
        if (result.candidate.evidence.kind !== 'lookup' || independent(result.candidate, a.people)) sound.push(result.candidate);
        else kept.unsound.push(result.key);
      }
      kept.refused = keepHandles(a, sound).refused;
      const at = now();
      const before = new Map((state.discovery ?? []).map((entry) => [entry.key, entry]));
      // An outcome belongs to the run the round was made in, whichever run the account is on by now.
      const fresh: XDiscovery[] = results.map(({ candidate, withdraw, ...result }) => {
        // A handle already verified as somebody else's stays theirs.
        const refused = candidate ? kept.refused.find((one) => one.handle === candidate.handle) : undefined;
        const last = before.get(result.key);
        const attempts = last && last.runId === runId ? last.attempts + 1 : 1;
        if (kept.unsound.includes(result.key)) return { ...result, handle: undefined, outcome: 'candidate_unconfirmed', detail: SENTENCES.candidate_unconfirmed + CHANGED_MEANWHILE, settled: false, runId, at, attempts };
        return refused
          ? { ...result, handle: undefined, outcome: 'candidate_unconfirmed', detail: SENTENCES.candidate_unconfirmed + (refused.contested ? CONTESTED : ' The handle is already verified as somebody else’s.'), settled: true, runId, at, attempts }
          : { ...result, runId, at, attempts };
      });
      state.discovery = [...(state.discovery ?? []).filter((entry) => !fresh.some((one) => one.key === entry.key)), ...fresh].slice(-200);
      state.discovering = undefined;
    });
    if (!kept.mine) {
      // Nothing of this round is on the record. The caller is told how the record stands.
      await done('skipped', 'A later round took this one’s place before it had saved, so nothing it found was kept.');
      return report(
        after,
        'in_progress',
        'This round was held up for longer than a round keeps its place, and a later round took the place over before this one had saved. Nothing this round found was kept: the later round asked about the same people, and its answers are the record. `people` is the record as it stands now. Call again in a few minutes for anyone still to be looked up.',
      );
    }
    const ended = (xState(after).discovery ?? []).filter((entry) => asked.some((person) => person.key === entry.key));
    const withHandle = asked.filter((person) => holdings(after).has(person.key)).length;
    await done(hello.ok ? 'done' : 'failed', `${withHandle} with a verified handle, ${asked.length - withHandle} without, ${ended.filter((entry) => !entry.settled).length} left open`);
    return report(
      after,
      'done',
      'Each person’s `handle` is verified and can be searched with search_x_posts. A person with no `handle` is a gap to say in your reply, never a sign that they do not post. Nothing a lookup suggested is shown before it is confirmed.',
      { asked: asked.map((person) => person.key) },
    );
  } catch (error) {
    await release().catch(() => {});
    await done('failed', 'The round of lookups was stopped.').catch(() => {});
    throw error;
  } finally {
    clearInterval(beat);
  }
}

// Activity text for a finished round. It reads the value as it comes.
export function discoveryLabel(value: unknown) {
  const result = (value ?? {}) as { status?: unknown; people?: unknown; asked?: unknown };
  const people: { handle?: unknown }[] = Array.isArray(result.people) ? result.people : [];
  if (result.status === 'done') return `${plural(Array.isArray(result.asked) ? result.asked.length : 0, 'person', 'people')} looked up, ${people.filter((person) => !person?.handle).length} of the buying group without a handle`;
  if (result.status === 'unavailable') return 'Profile lookup is unavailable';
  if (result.status === 'in_progress') return 'Lookups already under way';
  return 'Nobody left to look up';
}
