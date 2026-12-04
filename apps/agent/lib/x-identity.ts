// Whether an X profile suggested for a published buying-group person is theirs. The suggestion comes from
// a private lookup (lib/x-discovery.ts hands each candidate here as its `corroborate`) or from a
// provider's profile of them that the account holds as a candidate (lib/x-candidates.ts does the same).
// A candidate is confirmed only by something this server reads for itself, which ties that exact handle
// to that person. What a provider's profile states, that a lookup and such a profile agree, and any page
// either points to on anybody else's site, confirm nothing: two indexes can carry the same upstream
// record. A lookup's own word about its match is not read here either: a candidate that the lookup tied
// to the person by the LinkedIn address the account holds for them is settled in lib/x-discovery.ts and
// never handed here, and one it could not tie that way counts for nothing in these checks.
//
// Three things can confirm a handle, asked in this order, and the first to answer decides:
//
//   The account already holds it.  The handle is verified on this account for this same person, on
//     evidence this server read for itself (lib/x-authorship.ts). Verified for anybody else, or as the
//     company's own account, it is refused outright. Held only as a provider's candidate, it is no
//     answer either way, and the checks below are made as for any other candidate.
//
//   A page on the company's own site.  A team page that already verified somebody's handle, or a page on
//     the account's own domain the lookup pointed to, read by this server and held to the rules
//     find_x_handles holds a page to: the link sits in this one person's block, under their name. A page
//     that puts the handle under another name refuses it.
//
//   The person's employer-anchored GitHub profile.  Every link of this chain is read here:
//       the company     its own page, which links a GitHub account under the person's name (find_x_handles
//                       saves that link when it reads the page). Failing that, a GitHub organisation
//                       confirmed as the company's (lib/github-orgs.ts)
//       the person      the account the page links under their name. Failing that, an account the
//                       organisation lists among its public members today, whose profile shows the
//                       person's exact name, and no second member's does
//       the X account   the profile's own X field, or its website when that is an X profile, states
//                       exactly this handle. Failing both, the one site the profile links: its homepage,
//                       when its own metadata names the person and states this X account and no other
//                       (lib/x-site-meta.ts), or its page, when that carries the person's name and links
//                       this X account and no other. Failing that too, the X account's own bio, held to
//                       the two facts the chain has already established: it links that same site, and it
//                       names the company
//     A profile that states another X account refuses the candidate, and so does a site that gives another.
//
// The bio is the one place where an X account is taken at its own word, so it is held narrowly. The site
// has to be the very one the employer-anchored profile gives, on a host of the person's own, and the
// company has to be named as where they work, linked or mentioned as its own X account. An account that
// only shows the person's name, or whose handle is the person's name or their GitHub login, matches
// nothing: a name is anybody's to type, and a handle that was once theirs, or is theirs elsewhere, can be
// somebody else's on X today. A bio that links the site and does not name the company is left unconfirmed.
//
// Four rules hold in code:
//
//   A name is never enough.  A matching name, or a login that looks like one, picks which of the
//     organisation's own members to open and nothing more. Nobody outside the company's own page and
//     that public member list is looked at, and neither GitHub nor X is searched by a name or by a
//     handle. Only the one handle that was suggested is ever asked of X, and no handle is made up to try.
//
//   The account's LinkedIn address decides when it can.  A profile that links a different LinkedIn
//     profile from the one the account holds is a namesake's. Two members by the name, or two people on
//     the account by the name, with nothing to tell them apart, confirm nobody. LinkedIn is never opened.
//
//   Nothing personal is read or kept.  Four fields of a GitHub profile are read: the login, the name,
//     the X field and the website. Its email address, location and bio are never read out of GitHub's
//     answer. Of an X account, its own bio and the addresses its profile links are read, compared, and
//     dropped: neither is written anywhere. Nothing is written to the account record here but three
//     counts, and a refusal names no account and no handle: an account that was opened and is not the
//     person's is named nowhere.
//
//   Asking is bounded and not repeated.  The requests count on the run's GitHub allowance and on a
//     smaller one of this module's own, and a page is a page read like any other. What was read is kept
//     for the pass, so a second candidate, or a second try, does not ask for the same thing again.
//
// A check that could not be made (GitHub or X did not answer, the allowance is used, the company's pages
// link no GitHub account for the person and no organisation is confirmed) is `transient`: it says
// nothing about the handle, and may be asked again.
import { linkedinProfile } from './crust-signals.ts';
import { sameSite } from './domain.ts';
import { ownedOrgs } from './github-orgs.ts';
import { canonicalUrl, githubAllowance, publicUrl, readSource, wordsOf, type SignalDeps } from './signals.ts';
import { readAccount, updateAccount, type Account, type Person, type Run } from './store.ts';
import { independent } from './x-authorship.ts';
import type { Corroboration, Corroborator, XCandidate } from './x-discovery.ts';
import { companyLike, memberRefusal, profileHandle, readPageHandles, resembles, sameName, type Company } from './x-handles.ts';
import { xHandle } from './x-search.ts';
import { handleOwner, xState, type XHandleRecord } from './x-signals.ts';
import { siteStatesHandle } from './x-site-meta.ts';

// How many confirmed organisations and members of each are listed, how many members are opened for one
// person, how many pages of the company's site are read for one candidate, how many GitHub requests, page
// reads and X profiles a run may ask for here, and how long one request may take.
export const identityLimits = { orgs: 2, members: 100, loginsPerPerson: 3, pagesPerCandidate: 3, githubRequests: 20, pageReads: 6, profileReads: 6, timeoutMs: 10_000 };
// The counts are kept beside the run's other lookups. lib/store.ts does not describe them yet, so they
// are typed here, as lib/x-signals.ts types its own.
type Lookups = Run['lookups'] & { xIdentityReads?: number; xIdentityPages?: number; xIdentityProfiles?: number };
type Deps = SignalDeps & { env?: NodeJS.ProcessEnv; xProfile?: XProfileReader };

const clean = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const failure = (error: unknown) => String((error as Error)?.message ?? error).replace(/\s+/g, ' ').slice(0, 160);
const plural = (count: number, one: string, many = one + 's') => `${count} ${count === 1 ? one : many}`;
const open = (account: Account) => account.run.status === 'running' || account.run.status === 'queued';
const noRun = (domain: string) => new Error(`No research run is open for ${domain}. A run starts from the account page’s Research or Refresh button, and this one has already finished.`);
const yes = (kind: string, url: string, shown: string): Corroboration => ({ verified: true, anchor: { kind, url, shown } });
const no = (reason: string): Corroboration => ({ verified: false, reason });
const later = (reason: string): Corroboration => ({ verified: false, transient: true, reason });

// ---------------------------------------------------------------- What a run may ask
type Answer<T> = { ok: true; value: T } | { ok: false; why: string };
// Takes one GitHub request, one page read or one X profile from what the run has left. Empty when it is
// granted, otherwise why it is not.
async function take(account: Account, kind: 'github' | 'page' | 'profile', env: NodeJS.ProcessEnv): Promise<string> {
  // Set afresh each time the change is applied, as any change that reports to its caller must be.
  const out = { why: '' };
  await updateAccount(account.domain, (a) => {
    out.why = '';
    if (!open(a) || a.run.id !== account.run.id) throw noRun(account.domain);
    const lookups = a.run.lookups as Lookups;
    if (kind === 'page' || kind === 'profile') {
      const [name, most, what] = kind === 'page' ? (['xIdentityPages', identityLimits.pageReads, 'page'] as const) : (['xIdentityProfiles', identityLimits.profileReads, 'X profile'] as const);
      if ((lookups[name] ?? 0) >= most) {
        out.why = `This run has already read ${plural(most, what)} for this check.`;
        return false;
      }
      lookups[name] = (lookups[name] ?? 0) + 1;
      return;
    }
    if ((lookups.xIdentityReads ?? 0) >= identityLimits.githubRequests) out.why = `This run allows ${plural(identityLimits.githubRequests, 'GitHub request')} for this check and has used them.`;
    else if ((lookups.githubReads ?? 0) >= githubAllowance(env)) out.why = `This run allows ${plural(githubAllowance(env), 'GitHub request')} and has used them.`;
    if (out.why) return false;
    lookups.xIdentityReads = (lookups.xIdentityReads ?? 0) + 1;
    lookups.githubReads = (lookups.githubReads ?? 0) + 1;
  });
  return out.why;
}
// What was read in a run, kept on the server that asked for as long as a pass lasts. Candidates are
// checked several at a time, so what is kept is the asking itself: two candidates that need the same
// member list wait for one request. An asking that did not get its answer is forgotten, to be made again.
const answers = new Map<string, { at: number; answer: Promise<Answer<unknown>> }>();
const KEPT_MS = 20 * 60_000;
function once<T>(account: Account, what: string, ask: () => Promise<Answer<T>>): Promise<Answer<T>> {
  const key = account.domain + ' ' + account.run.id + ' ' + what;
  const kept = answers.get(key);
  if (kept && Date.now() - kept.at < KEPT_MS) return kept.answer as Promise<Answer<T>>;
  for (const [name, entry] of answers) if (Date.now() - entry.at > KEPT_MS || answers.size > 400) answers.delete(name);
  const forget = () => void (answers.get(key)?.answer === answer && answers.delete(key));
  const answer: Promise<Answer<T>> = ask().then(
    (said) => {
      if (!said.ok) forget();
      return said;
    },
    (error) => {
      forget();
      throw error;
    },
  );
  answers.set(key, { at: Date.now(), answer });
  return answer;
}

// ---------------------------------------------------------------- Asking GitHub
// One request to GitHub's API, at its own fixed host. `pick` takes the fields this module reads, and the
// rest of the answer is dropped where it arrives. Null is GitHub saying there is no such thing.
const github = <T>(account: Account, path: string, pick: (body: unknown) => T | null, deps: Deps) =>
  once<T | null>(account, 'github ' + path, async () => {
    const env = deps.env ?? process.env;
    const refused = await take(account, 'github', env);
    if (refused) return { ok: false, why: refused };
    try {
      const headers: Record<string, string> = { accept: 'application/vnd.github+json', 'user-agent': 'account-research', 'x-github-api-version': '2022-11-28' };
      if (env.GITHUB_TOKEN) headers.authorization = 'Bearer ' + env.GITHUB_TOKEN;
      const limit = AbortSignal.timeout(identityLimits.timeoutMs);
      const response = await (deps.http ?? fetch)('https://api.github.com' + path, { headers, signal: deps.signal ? AbortSignal.any([deps.signal, limit]) : limit });
      if (!response.ok && response.status !== 404) return { ok: false, why: response.status === 429 || response.status === 403 ? 'GitHub’s request limit is used up for now.' : `GitHub returned ${response.status}.` };
      return { ok: true, value: response.status === 404 ? null : pick(await response.json()) };
    } catch (error) {
      if (deps.signal?.aborted || (error as Error)?.name === 'AbortError') throw error;
      return { ok: false, why: 'GitHub could not be asked: ' + failure(error) + '.' };
    }
  });
const LOGIN = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const fields = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
// The logins of an organisation's public members. An application or a bot is not a person.
const memberLogins = (body: unknown): string[] =>
  (Array.isArray(body) ? body : [])
    .flatMap((entry) => {
      const login = clean(fields(entry).login);
      return LOGIN.test(login) && (fields(entry).type ?? 'User') === 'User' ? [login] : [];
    })
    .slice(0, identityLimits.members);
// The four fields of a profile that are read. Everything else GitHub returns for a user stays in its answer.
type Profile = { login: string; name: string; x: string; site: string };
const profileOf = (body: unknown): Profile | null => {
  const user = fields(body);
  const login = clean(user.login);
  if (!LOGIN.test(login) || user.type !== 'User') return null;
  return { login, name: clean(user.name).slice(0, 120), x: clean(user.twitter_username).slice(0, 40), site: clean(user.blog).slice(0, 300) };
};
// One page, read once in a run through the run's own reader, so it counts as a page read and shows on
// Activity. A page that cannot be read is an empty page: it ties nothing to anyone, and is not asked for twice.
const pageText = (account: Account, url: URL, deps: Deps) =>
  once<string>(account, 'page ' + canonicalUrl(url), async () => {
    const refused = await take(account, 'page', deps.env ?? process.env);
    if (refused) return { ok: false, why: refused };
    const page = await readSource(account.domain, url.href, deps);
    return { ok: true, value: page.read ? page.text : '' };
  });

// ---------------------------------------------------------------- Asking X
// What an X account says of itself: its bio, and the addresses its profile links. X's own embed service
// returns both without a sign-in, in the data of the timeline it serves for one account, at one fixed
// host. Only the entry of the account that was asked for is read: somebody it reposted or answered is
// another account, with a bio of their own. The bio is compared and never kept, and nothing else of the
// answer is read. Tests hand in a stand-in.
export type XProfile = { handle: string; bio: string; links: string[] };
export type XProfileReader = (handle: string, ask: { http?: typeof fetch; signal?: AbortSignal }) => Promise<XProfile | null>;
const X_EMBED = 'https://syndication.twitter.com/srv/timeline-profile/screen-name/';
const EMBED_DATA = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/;
// The asked account's own entry in what the embed service returned, or null when it holds none.
export function embeddedProfile(html: string, handle: string): XProfile | null {
  const found = EMBED_DATA.exec(html);
  if (!found) return null;
  let data: unknown;
  try {
    data = JSON.parse(found[1]);
  } catch {
    return null;
  }
  const wanted = handle.toLowerCase();
  let seen = 0;
  const walk = (node: unknown, depth: number): XProfile | null => {
    if (!node || typeof node !== 'object' || depth > 14 || ++seen > 20_000) return null;
    const entry = fields(node);
    if (clean(entry.screen_name).toLowerCase() === wanted && typeof entry.description === 'string') {
      const entities = fields(entry.entities);
      const linked = [fields(entities.url).urls, fields(entities.description).urls].flatMap((list) => (Array.isArray(list) ? list : [])).map((one) => clean(fields(one).expanded_url));
      return { handle: clean(entry.screen_name), bio: clean(entry.description).slice(0, 400), links: [...new Set(linked.filter(Boolean))].slice(0, 8) };
    }
    for (const value of Array.isArray(node) ? node : Object.values(entry)) {
      const inner = walk(value, depth + 1);
      if (inner) return inner;
    }
    return null;
  };
  return walk(data, 0);
}
const viaXEmbed: XProfileReader = async (handle, ask) => {
  const limit = AbortSignal.timeout(identityLimits.timeoutMs);
  // A redirect is not followed: the answer has to be X's own, for the account that was asked for.
  const response = await (ask.http ?? fetch)(X_EMBED + encodeURIComponent(handle), { headers: { accept: 'text/html', 'user-agent': 'account-research' }, redirect: 'manual', signal: ask.signal ? AbortSignal.any([ask.signal, limit]) : limit });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`X returned ${response.status} for this profile`);
  return embeddedProfile(await response.text(), handle);
};
// One account's profile, asked once in a run. Null is X returning no profile under that handle.
const xProfile = (account: Account, handle: string, deps: Deps) =>
  once<XProfile | null>(account, 'x ' + handle.toLowerCase(), async () => {
    const refused = await take(account, 'profile', deps.env ?? process.env);
    if (refused) return { ok: false, why: refused };
    try {
      const stated = await (deps.xProfile ?? viaXEmbed)(handle, { http: deps.http, signal: deps.signal });
      // An answer about any other account is no answer about this one.
      return { ok: true, value: stated && clean(stated.handle).toLowerCase() === handle.toLowerCase() ? stated : null };
    } catch (error) {
      if (deps.signal?.aborted || (error as Error)?.name === 'AbortError') throw error;
      return { ok: false, why: 'X could not be asked for this profile: ' + failure(error) + '.' };
    }
  });

// ---------------------------------------------------------------- The account's own word
// The page an already verified handle rests on. Only a handle that stands on evidence this server read
// for itself is asked this: a provider's profile is no page, and what it states is the same kind of word
// the lookup's is.
function anchorOf(record: XHandleRecord): Corroboration | undefined {
  const evidence = record.evidence;
  if (evidence.kind === 'page') return yes('company page', evidence.url, evidence.shown);
  if (evidence.kind === 'anchor') return yes(evidence.anchor, evidence.url, evidence.shown);
  return undefined;
}

// ---------------------------------------------------------------- The company's own pages
const onSite = (url: URL, domain: string) => sameSite(url.hostname, domain) || url.hostname.toLowerCase().endsWith('.' + domain);
// The pages of the company's site worth reading for one candidate: a page on the account's own domain
// the lookup pointed to, then the team pages that already verified somebody's handle. A page on any
// other site the lookup pointed to is the lookup's word, and is not read.
function companyPages(account: Account, candidate: XCandidate): URL[] {
  const pages = new Map<string, URL>();
  const add = (address: unknown) => {
    const checked = publicUrl(address);
    if (checked.ok && onSite(checked.url, account.domain) && pages.size < identityLimits.pagesPerCandidate && !pages.has(canonicalUrl(checked.url))) pages.set(canonicalUrl(checked.url), checked.url);
  };
  for (const hint of Array.isArray(candidate.hints) ? candidate.hints : []) add(hint);
  for (const record of xState(account).handles) if (record.owner === 'person' && record.evidence.kind === 'page') add(record.evidence.url);
  return [...pages.values()];
}
// What one page of the company's site says about the handle: theirs, somebody else's, or nothing.
async function onCompanyPage(account: Account, person: Person, handle: string, url: URL, company: Company, deps: Deps): Promise<Corroboration | undefined> {
  const page = await pageText(account, url, deps);
  if (!page.ok) return undefined;
  const member = readPageHandles(page.value, company).members.find((entry) => entry.handle.toLowerCase() === handle.toLowerCase());
  if (!member) return undefined;
  if (!sameName(member.name, person.name)) return no('A page on the company’s own site puts this handle under another name.');
  // The person is on the account, which is the second piece of evidence a page's layout needs.
  return memberRefusal(member, true) ? undefined : yes('company page', url.href, member.shown);
}

// ---------------------------------------------------------------- The employer-anchored GitHub profile
const ORG_NAME = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
// The organisations that stand as the company's by the one rule (lib/github-orgs.ts), those its GitHub
// profile ties to the company first. An account a company page only linked is not among them: it may be a
// contributor's or a dependency's, and its members are nobody the company vouches for.
const confirmedOrgs = (account: Account) => ownedOrgs(account).filter((org) => ORG_NAME.test(org.name)).map((org) => org.name).slice(0, identityLimits.orgs);
const NO_ORG = 'No GitHub organisation is confirmed as the company’s, so there is no member list to look in.';
const NOT_TIED = 'Their GitHub profile states no X account, and the site it links does not tie this one to them.';
// Whether the account itself holds a second person by this name: another person found for it, or two
// rows of its roster.
const hasNamesake = (account: Account, person: Person) =>
  Object.values(account.people).some((other) => other.key !== person.key && sameName(other.name, person.name)) || (account.orgChart?.rows ?? []).filter((row) => sameName(row.name, person.name)).length > 1;
const nameWords = (name: string) => name.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().split(/[^a-z]+/).filter((word) => word.length >= 3);
// How many words of the name a login holds. It orders which members are opened first and decides nothing.
const likeness = (login: string, name: string) => nameWords(name).filter((word) => login.toLowerCase().replace(/[^a-z]/g, '').includes(word)).length;
// A profile's website as an address this server would read. GitHub lets it be written without https.
const siteOf = (value: string) => {
  if (!value) return undefined;
  const checked = publicUrl(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value.replace(/^http:\/\//i, 'https://') : 'https://' + value);
  return checked.ok ? checked.url : undefined;
};
// A site of the person's own: not X, GitHub or LinkedIn, which are read as what they are or not at all,
// and not the company's site, whose pages are read above.
const SHARED = ['x.com', 'twitter.com', 'github.com', 'linkedin.com'];
const hostOf = (url: URL) => url.hostname.toLowerCase().replace(/^www\./, '');
const among = (url: URL, hosts: string[]) => hosts.some((shared) => hostOf(url) === shared || hostOf(url).endsWith('.' + shared));
const personalSite = (url: URL, domain: string) => !among(url, SHARED) && !onSite(url, domain);
// Hosts that many people share, where a page's address and not its host says whose it is. A bio that
// links one of these has linked a place, not a site of the person's own, so it matches nothing.
const MANY_PEOPLE = ['medium.com', 'substack.com', 'linktr.ee', 'bsky.app', 'youtube.com', 'youtu.be', 'twitch.tv', 'instagram.com', 'facebook.com', 'threads.net', 'mastodon.social', 'hachyderm.io', 'dev.to', 'about.me', 'gitlab.com', 'stackoverflow.com', 'npmjs.com', 'crates.io', 'keybase.io', 'notion.site', 'google.com', 't.co', 'bit.ly', 't.me', 'discord.gg', 'discord.com'];
// The GitHub accounts the company's own pages put under this person's name, with the page that does
// (find_x_handles saves them when it reads a page). The page is the company's own word for which
// profile is theirs.
type Member = { login: string; org?: string; page?: string };
const pageLinked = (account: Account, person: Person): Member[] =>
  (xState(account).github ?? []).filter((link) => sameName(link.person, person.name) && LOGIN.test(link.login)).map((link) => ({ login: link.login, page: link.url }));
const shortUrl = (address: string) => {
  try {
    return canonicalUrl(new URL(address));
  } catch {
    return 'the company’s own page';
  }
};
const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Whether an X account's own profile names the company as where its owner works: it links the company's
// own site, it mentions the company's own X account, or its bio says “at” the company or writes its
// domain out. The company's name standing anywhere else in a bio is a word, and is not taken for that.
function namesCompany(stated: XProfile, account: Account, company: Company): boolean {
  if (stated.links.some((link) => Boolean(siteOf(link) && onSite(siteOf(link)!, company.domain)))) return true;
  const own = new Set(xState(account).handles.filter((record) => record.owner === 'account' && independent(record, account.people)).map((record) => record.handle.toLowerCase()));
  for (const mention of stated.bio.matchAll(/@([A-Za-z0-9_]{1,15})/g)) if (own.has(mention[1].toLowerCase()) || companyLike(mention[1], company)) return true;
  const names = [clean(company.name), company.domain.split('.')[0]].filter((name) => name.length >= 2);
  if (names.some((name) => new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:at|@)\\s+${escaped(name)}(?![\\p{L}\\p{N}])`, 'iu').test(stated.bio))) return true;
  return new RegExp(`(?:^|[^\\p{L}\\p{N}.])${escaped(company.domain)}(?![\\p{L}\\p{N}])`, 'iu').test(stated.bio);
}
async function onGithub(account: Account, person: Person, handle: string, company: Company, deps: Deps): Promise<Corroboration> {
  // The company's own page is the firmer tie and costs no list: when it links an account under their
  // name, that account is the one opened, and the organisation's members are not listed.
  const linked = pageLinked(account, person).slice(0, identityLimits.loginsPerPerson);
  const orgs = confirmedOrgs(account);
  if (!linked.length && !orgs.length) return later(NO_ORG);
  const members: Member[] = [];
  const listed: string[] = [];
  let problem = '';
  for (const org of linked.length ? [] : orgs) {
    const list = await github(account, `/orgs/${org}/public_members?per_page=${identityLimits.members}`, memberLogins, deps);
    if (!list.ok) {
      problem = list.why;
      continue;
    }
    listed.push(org);
    for (const login of list.value ?? []) if (!members.some((member) => member.login.toLowerCase() === login.toLowerCase())) members.push({ org, login });
  }
  // A list that could not be read says nothing about anyone.
  if (!linked.length && !listed.length) return later(problem);
  // What is said about a person names only the organisations whose members were listed.
  const where = listed.map((org) => 'github.com/' + org).join(' and ');
  // Only members whose login looks made from the name are opened, the closest first.
  const candidates = linked.length
    ? linked
    : members
        .filter((member) => resembles(member.login, person.name))
        .sort((a, b) => likeness(b.login, person.name) - likeness(a.login, person.name))
        .slice(0, identityLimits.loginsPerPerson);
  const named: (Profile & Member)[] = [];
  for (const candidate of candidates) {
    const read = await github(account, '/users/' + candidate.login, profileOf, deps);
    if (!read.ok) return later(read.why);
    // An account the company's page links under their name is theirs on the page's word. A member of the
    // organisation is theirs only when the profile shows their exact name.
    if (read.value && (candidate.page || sameName(read.value.name, person.name))) named.push({ ...candidate, ...read.value });
  }
  if (!named.length) return no(linked.length ? 'The GitHub account the company’s own page links under their name is not a person’s profile GitHub returns.' : `No public member of ${where} shows that name on their GitHub profile.`);

  // The LinkedIn address the account holds decides between namesakes, when a profile links one.
  const mine = linkedinProfile(person.linkedinUrl)?.handle;
  const tie = (profile: Profile) => {
    const theirs = linkedinProfile(profile.site)?.handle;
    return !theirs || !mine ? 'none' : theirs === mine ? 'same' : 'other';
  };
  const own = named.filter((profile) => tie(profile) !== 'other');
  if (!own.length) return no('The GitHub profile by that name links a different LinkedIn profile from the one the account holds.');
  const tied = own.filter((profile) => tie(profile) === 'same');
  if (tied.length !== 1 && own.length > 1) return no(linked.length ? 'The company’s own pages link more than one GitHub account under that name, and nothing tells them apart.' : `More than one public member of ${where} shows that name, and nothing tells them apart.`);
  if (tied.length !== 1 && hasNamesake(account, person)) return no(`The account holds more than one person named ${person.name}, and the GitHub profile by that name shows nothing that tells them apart.`);
  const profile = tied.length === 1 ? tied[0] : own[0];

  // What the profile itself states: its X field, and its website when that is an X profile.
  const is = (stated: string) => stated.toLowerCase() === handle.toLowerCase();
  const site = siteOf(profile.site);
  const stated = [xHandle(profile.x), site ? profileHandle(site.href) : undefined].filter((entry): entry is string => Boolean(entry));
  const shownAs = profile.name || person.name;
  const member = profile.page ? `github.com/${profile.login}, which ${shortUrl(profile.page)} links under their name` : `github.com/${profile.login}, a public member of github.com/${profile.org}`;
  if (stated.length)
    return stated.every(is)
      ? yes('GitHub profile', 'https://github.com/' + profile.login, `${shownAs} (${member}) gives x.com/${handle} as their X account` + (tied.length === 1 ? ', and links the LinkedIn profile the account holds.' : '.'))
      : no('Their GitHub profile states a different X account.');
  // With neither, the one site the profile links is read. Its homepage is asked first for what it states
  // in its own metadata: a site of the person's own that names them there and gives one X account has
  // said whose that account is, for or against, and the page is not read a second time for its links
  // (lib/x-site-meta.ts). That read counts on this check's page allowance, as the next one does.
  if (!site || !personalSite(site, account.domain)) return no('Their GitHub profile states no X account.');
  const meta = await siteStatesHandle(account.domain, { site, names: [person.name, profile.name], handle }, { ...deps, allow: () => take(account, 'page', deps.env ?? process.env) });
  if (meta.said === 'theirs') return yes('personal site', meta.url, `${shownAs} (${member}) links ${hostOf(site)} on GitHub. ${meta.shown}`);
  if (meta.said === 'another') return no(NOT_TIED);
  // Metadata that says nothing, or was not read, says nothing about the handle. The page is then read
  // for its words. It has to carry the person's name and link this X account and no other: a page that
  // links several does not say which is theirs.
  const page = await pageText(account, site, deps);
  if (!page.ok) return later(page.why);
  const found = readPageHandles(page.value, company);
  const links = [...new Set([...found.members, ...found.unattributed, ...found.account.filter((entry) => entry.why === 'site_link')].map((entry) => entry.handle.toLowerCase()))];
  const carriesName = (' ' + wordsOf(page.value) + ' ').includes(' ' + wordsOf(person.name) + ' ');
  if (carriesName && links.length === 1)
    return is(links[0])
      ? yes('personal site', site.href, `The site linked from ${shownAs}’s GitHub profile (${member}) carries their name and links x.com/${handle} and no other X account.`)
      : // Their own site gives another X account as theirs, which is an answer.
        no(NOT_TIED);

  // The site does not say. What is left is the X account's own word, held to the two facts the chain
  // above has established: the site this profile gives, and the company. Both have to be in it.
  if (among(site, MANY_PEOPLE)) return no(NOT_TIED);
  const read = await xProfile(account, handle, deps);
  if (!read.ok) return later(read.why);
  if (!read.value) return no('Their GitHub profile states no X account, the site it links does not tie this one to them, and X returned no profile under the handle to compare.');
  if (!read.value.links.some((link) => Boolean(siteOf(link) && hostOf(siteOf(link)!) === hostOf(site)))) return no('Their GitHub profile states no X account, and the X account’s own profile does not link the site their GitHub profile links.');
  if (!namesCompany(read.value, account, company)) return no('The X account’s own profile links the site their GitHub profile links and does not name the company, so nothing ties it to them as somebody who works there.');
  return yes('professional bio', 'https://github.com/' + profile.login, `${shownAs} (${member}) links ${hostOf(site)} on GitHub, and x.com/${handle} links the same site and names the company in its own bio.`);
}

// ---------------------------------------------------------------- The check
// Whether the profile suggested for one published person is theirs. It trusts nothing in the candidate
// but who is being asked about: the person is read from the account's own record, and the handle is
// compared, exactly, with what the account, the company's pages, the person's GitHub profile and, last,
// the X account's own bio state.
export const corroborateXCandidate: Corroborator = async (candidate, deps: Deps) => {
  const domain = clean(candidate?.company?.domain);
  const account = await readAccount(domain);
  if (!account || !open(account)) return later('No research run is open for this account.');
  const person = account.people[candidate.person?.key];
  const handle = xHandle(candidate.handle);
  if (!person?.publishedAt || !sameName(person.name, candidate.person.name)) return no('The candidate is not for a published person of this account.');
  if (!handle) return no('The candidate is not an X handle.');
  const company: Company = { domain, name: account.identity.name };
  if (companyLike(handle, company)) return no('The handle is the company’s own, which is not a person’s.');

  // What the account already holds for this handle settles it only when it stands on evidence this
  // server read for itself. A provider's profile that states the same handle is a second index and not
  // a confirmation: the checks below are made as if it were not there. One that gives the handle to
  // somebody else leaves it nobody's.
  const known = xState(account).handles.find((record) => record.handle.toLowerCase() === handle.toLowerCase());
  if (known) {
    const theirs = known.owner === 'person' && handleOwner(account, known).key === person.key;
    if (independent(known, account.people)) {
      if (!theirs) return no('The handle is already verified on this account as somebody else’s.');
      const anchor = anchorOf(known);
      if (anchor) return anchor;
    } else if (!theirs) return no('A provider’s profile gives this handle to somebody else on this account, and nothing independent says whose it is.');
  }
  for (const url of companyPages(account, candidate)) {
    const said = await onCompanyPage(account, person, handle, url, company, deps);
    if (said) return said;
  }
  return onGithub(account, person, handle, company, deps);
};

// What the check has to rest on for this account, read from the record without a call, for the tool to
// hand to the specialist beside the lookup's answer. With no organisation confirmed, only a page of the
// company's own site can confirm a candidate, so `note` says what would make the rest of the check possible.
export async function corroborationStanding(domain: string) {
  const account = await readAccount(domain);
  const githubOrganisations = account ? confirmedOrgs(account) : [];
  return {
    githubOrganisations,
    note: githubOrganisations.length
      ? 'A profile a lookup or a provider suggests is confirmed only by something this server reads for itself that ties that exact handle to the person: a handle already verified for them, a page on the company’s own site that links it under their name, or the GitHub profile the company’s own page links under their name, or that of a public member of the company’s confirmed organisation who shows their exact name, when it states that handle. Failing those, the X account’s own bio counts only when it links the site that GitHub profile gives and names the company. What a lookup says about its own match, and two sources that agree, confirm nothing.'
      : NO_ORG + ' Until one is, only a page on the company’s own site can confirm a profile the lookup suggests for somebody who has no verified handle, so such a profile mostly stays unconfirmed for now, which says nothing about whether they are on X. Confirm the organisation first: read_github does when its profile lists the account’s domain, and read_source does when a page on the account’s own site links to one that carries the company’s name. A link alone confirms nothing. Then call this again, naming in `retry` whoever is marked `retry_by_name`.',
  };
}
