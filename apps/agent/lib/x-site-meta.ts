// What a person's own homepage states, in its metadata, about their X account.
//
// A site of the person's own usually says whose it is and which X account goes with it in its head: its
// title, and the tags X itself reads to build a card (twitter:site, twitter:creator) or a link marked as
// the owner's other profile (rel="me"). The markdown a page is otherwise read as leaves the head out, so
// this is one read of the page as it was served, and of nothing in it but the head.
//
// It decides nothing about who anybody is. The caller has already tied the site to one person, by a
// chain it read for itself: the company's own page, the person's GitHub profile, the site that profile
// links (lib/x-identity.ts). Given that site, the names the chain shows for the person and one suggested
// handle, this says one of four things:
//
//   theirs    the homepage names them and its metadata states exactly this handle, and no other
//   another   the homepage names them and its metadata states one other handle, plainly made from their name
//   nothing   the page does not say, or does not say it unambiguously. Nothing follows about the handle
//   unread    the page was not read (no run, no allowance, no reader, a failed request). Nothing follows either
//
// The first two are given only when all of this holds, and anything short of it is `nothing`:
//
//   the address   is the homepage of a host of the person's own: https, the root of the host, not a host
//                 many people share (whose metadata is the host's own) and not the company's site
//   the page      is still that site's. One that gives its own address (canonical, og:url) on another host,
//                 or sends a browser on to one, is somebody else's page reached through the address
//   the head      was read to its end, so no tag that says otherwise was cut off
//   the owner     the title or the site's name is the person's name, or the page names them as its
//                 author, and it names nobody else as its author
//   the account   every tag that states an X account states the same one. A site's own account
//                 (twitter:site) is the person's only where the site is called by their name
//
// A different handle refuses the candidate only when it resembles the person's name. Site templates ship
// with their maker's handle in these tags, and one left in place says nothing about the person.
//
// Reading is bounded and not repeated. The page is asked for through the reader the tool was handed,
// which is Eve's checked fetch (lib/page-reader.ts): with no such reader nothing is fetched, and no other
// fetch stands in for it. One read counts as a page read on the run's allowance and on a smaller one of
// this module's own, shows on Activity like any other, and is kept for the pass, so a second candidate
// for the same site asks for nothing. Only the head's own fields are kept, in memory, for that long.
// Nothing is written to the account record but the two counts.
//
// Eve's fetch follows redirects and returns the address it was asked for, not the one it ended on. So a
// redirect is seen only in what the page says of itself. A page that was redirected to and gives no
// address of its own is held to the same rule as any other: it has to name the person.
import { canonicalUrl, publicUrl, publisherOf, sourceAllowance, type SignalDeps } from './signals.ts';
import { readAccount, startStep, updateAccount, type Account, type Run } from './store.ts';
import { personName, profileHandle, resembles, sameName } from './x-handles.ts';
import { xHandle } from './x-search.ts';

// How many homepages a run may read here, how much of a page is looked at, and how many of its tags.
// Eve hands back 50 KB at most, so the second is a ceiling for a reader that hands back more.
export const siteMetaLimits = { reads: 4, chars: 120_000, tags: 400 };
type Lookups = Run['lookups'] & { xSiteMetaReads?: number };
// `allow` is an allowance the caller keeps beside the run's own: it is asked once before a page is
// fetched, and answers with why not, or with nothing when the read may go ahead.
export type SiteMetaDeps = SignalDeps & { env?: NodeJS.ProcessEnv; allow?: () => Promise<string> };

const clean = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const failure = (error: unknown) => String((error as Error)?.message ?? error).replace(/\s+/g, ' ').slice(0, 160);
const slug = (value: string) => value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const parts = (name: string) => slug(name).split('-').filter(Boolean);
const bare = (host: string) => host.toLowerCase().replace(/^www\./, '');
const open = (account: Account) => account.run.status === 'running' || account.run.status === 'queued';

// ---------------------------------------------------------------- The head
export type MetaField = 'twitter:site' | 'twitter:creator' | 'rel=me';
type NameField = 'title' | 'og:title' | 'twitter:title' | 'og:site_name';
// What the head of one page states. `complete` is whether it was read to its end.
export type SiteMeta = {
  complete: boolean;
  // What the page calls itself, in the order it says so.
  calls: { field: NameField; value: string }[];
  authors: string[];
  handles: { field: MetaField; handle: string }[];
  // Where the page says it lives (canonical, og:url, twitter:url), as it wrote them.
  addresses: string[];
  // Where it sends a browser on to, if it does.
  refresh?: string;
};

const ENTITIES = new Map(Object.entries({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', middot: '·', bull: '•', rsquo: '’', lsquo: '‘', raquo: '»', laquo: '«', hellip: '…' }));
const decode = (text: string) =>
  text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (whole, body: string) => {
    if (body[0] !== '#') return ENTITIES.get(body.toLowerCase()) ?? whole;
    const code = /^#x/i.test(body) ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
const space = (char: string | undefined) => char === ' ' || char === '\n' || char === '\t' || char === '\r' || char === '\f';

// One tag, read a character at a time so that no page can make it slow. 'text' is a "<" that opens no
// tag, and 'cut' a tag the page ends inside.
type Tag = { name: string; closing: boolean; attrs: Map<string, string>; end: number };
function readTag(html: string, from: number): Tag | 'text' | 'cut' {
  const size = html.length;
  let at = from + 1;
  const closing = html[at] === '/';
  if (closing) at++;
  if (at >= size) return 'cut';
  if (!/[A-Za-z]/.test(html[at])) return 'text';
  const nameAt = at;
  while (at < size && /[A-Za-z0-9:-]/.test(html[at])) at++;
  const name = html.slice(nameAt, at).toLowerCase();
  const attrs = new Map<string, string>();
  for (;;) {
    while (at < size && (space(html[at]) || html[at] === '/')) at++;
    if (at >= size) return 'cut';
    if (html[at] === '>') return { name, closing, attrs, end: at + 1 };
    const keyAt = at;
    while (at < size && !space(html[at]) && html[at] !== '=' && html[at] !== '>' && html[at] !== '/') at++;
    if (at === keyAt) {
      // An "=" with no name before it.
      at++;
      continue;
    }
    const key = html.slice(keyAt, at).toLowerCase();
    while (at < size && space(html[at])) at++;
    let value = '';
    if (html[at] === '=') {
      at++;
      while (at < size && space(html[at])) at++;
      const quote = html[at];
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, at + 1);
        if (close === -1) return 'cut';
        value = html.slice(at + 1, close);
        at = close + 1;
      } else {
        const valueAt = at;
        while (at < size && !space(html[at]) && html[at] !== '>') at++;
        value = html.slice(valueAt, at);
        if (value.endsWith('/') && html[at] === '>') value = value.slice(0, -1);
      }
    }
    // The first of two attributes by one name is the one a browser keeps.
    if (!attrs.has(key) && attrs.size < 24) attrs.set(key, clean(decode(value)).slice(0, 600));
  }
}

// Names a template leaves where a handle should go. A tag that holds one states no account.
const PLACEHOLDERS = new Set('username yourusername your_username yourhandle your_handle yourname your_name handle twitterhandle twitter_handle twitter x user example site creator author me changeme todo null undefined none'.split(' '));
// The handle a tag's value gives: "@name", "name", or the address of a profile.
function statedHandle(value: string): string | undefined {
  const text = value.trim();
  const address = /^https?:\/\//i.test(text) ? text : /^(?:www\.)?(?:x|twitter)\.com\//i.test(text) ? 'https://' + text : undefined;
  const handle = address ? profileHandle(address) : /^@?[A-Za-z0-9_]{1,15}$/.test(text) ? text.replace(/^@/, '') : undefined;
  return handle && !PLACEHOLDERS.has(handle.toLowerCase()) ? handle : undefined;
}

// What stands in a head beside its title. Scripts, styles and what a page shows only without scripts are
// passed over whole: a tag written inside one is not the page's own.
const PASSED_OVER = new Set(['script', 'style', 'noscript', 'template', 'noframes']);
const HEAD_ONLY = new Set(['meta', 'link', 'base', 'basefont', 'bgsound']);
// Reads the head of a page as it was served, and nothing after it. The head ends where the page says it
// does, or, on a page written without that tag, at the first thing that can only stand in a body, which
// is where a browser ends it too. A tag in the body is never read: a page can quote anybody's markup.
// `truncated` is the reader saying it cut the page short.
export function headMeta(served: string, truncated = false): SiteMeta {
  const whole = typeof served === 'string' ? served : '';
  const cut = truncated || whole.length > siteMetaLimits.chars;
  const html = whole.slice(0, siteMetaLimits.chars).replace(/^﻿/, '');
  const meta: SiteMeta = { complete: false, calls: [], authors: [], handles: [], addresses: [] };
  const state = (field: MetaField, handle: string | undefined) => {
    if (handle && !meta.handles.some((entry) => entry.field === field && entry.handle.toLowerCase() === handle.toLowerCase())) meta.handles.push({ field, handle });
  };
  const add = (list: string[], value: string) => void (value && !list.includes(value) && list.push(value));
  const closeOf = (name: string, from: number) => {
    const close = new RegExp(`</${name}\\s*>`, 'gi');
    close.lastIndex = from;
    const found = close.exec(html);
    return found ? { from: found.index, to: found.index + found[0].length } : undefined;
  };
  let at = 0;
  let seen = 0;
  let titled = false;
  for (;;) {
    const next = html.indexOf('<', at);
    // Words outside any tag: the body has begun.
    if (html.slice(at, next === -1 ? undefined : next).trim()) {
      meta.complete = true;
      break;
    }
    if (next === -1) {
      meta.complete = !cut;
      break;
    }
    if (html.startsWith('<!--', next)) {
      const close = html.indexOf('-->', next + 4);
      if (close === -1) break;
      at = close + 3;
      continue;
    }
    // The doctype, and the declaration an XHTML page opens with.
    if (html[next + 1] === '!' || html[next + 1] === '?') {
      const close = html.indexOf('>', next);
      if (close === -1) break;
      at = close + 1;
      continue;
    }
    const tag = readTag(html, next);
    if (tag === 'cut') break;
    if (tag === 'text') {
      meta.complete = true;
      break;
    }
    if (++seen > siteMetaLimits.tags) break;
    at = tag.end;
    if (tag.closing) {
      if (tag.name === 'head' || tag.name === 'body' || tag.name === 'html') {
        meta.complete = true;
        break;
      }
      continue;
    }
    if (tag.name === 'html' || tag.name === 'head') continue;
    if (tag.name === 'title' || PASSED_OVER.has(tag.name)) {
      const close = closeOf(tag.name, at);
      if (!close) break;
      // The first title is the page's.
      if (tag.name === 'title' && !titled) {
        titled = true;
        const value = clean(decode(html.slice(at, close.from))).slice(0, 300);
        if (value) meta.calls.push({ field: 'title', value });
      }
      at = close.to;
      continue;
    }
    if (tag.name === 'meta') {
      const content = tag.attrs.get('content') ?? '';
      if ((tag.attrs.get('http-equiv') ?? '').toLowerCase() === 'refresh') {
        meta.refresh ??= /url\s*=\s*['"]?\s*([^'"\s;]+)/i.exec(content)?.[1];
        continue;
      }
      // X's own tags are written with `name`, Open Graph's with `property`, and sites mix the two.
      const key = (tag.attrs.get('name') || tag.attrs.get('property') || '').toLowerCase();
      if (!content) continue;
      if (key === 'twitter:site' || key === 'twitter:creator') state(key, statedHandle(content));
      else if (key === 'og:site_name' || key === 'og:title' || key === 'twitter:title') meta.calls.push({ field: key, value: content.slice(0, 300) });
      // An author given as an address names nobody.
      else if ((key === 'author' || key === 'article:author') && !/^https?:\/\//i.test(content)) add(meta.authors, content.slice(0, 200));
      else if (key === 'og:url' || key === 'twitter:url') add(meta.addresses, content);
      continue;
    }
    if (tag.name === 'link') {
      const rel = (tag.attrs.get('rel') ?? '').toLowerCase().split(' ');
      const href = tag.attrs.get('href') ?? '';
      if (href && rel.includes('canonical')) add(meta.addresses, href);
      if (href && rel.includes('me')) state('rel=me', statedHandle(href));
      continue;
    }
    if (HEAD_ONLY.has(tag.name)) continue;
    // Anything else can only stand in a body.
    meta.complete = true;
    break;
  }
  return meta;
}

// ---------------------------------------------------------------- What the head says of one handle
export type SiteMetaVerdict =
  // `url` is the homepage that was read, `fields` the tags that state the handle, and `shown` what the
  // page said, in words fit to be saved as the evidence a handle rests on.
  | { said: 'theirs'; url: string; fields: MetaField[]; shown: string }
  // The reason names no account: one that was read and is not the candidate is named nowhere.
  | { said: 'another'; url: string; fields: MetaField[]; reason: string }
  | { said: 'nothing'; reason: string }
  | { said: 'unread'; reason: string };
const nothing = (reason: string): SiteMetaVerdict => ({ said: 'nothing', reason });
const unread = (reason: string): SiteMetaVerdict => ({ said: 'unread', reason });

// What separates a name from the rest of a title: “Jane Doe | Notes”, “Jane Doe – Engineer”, “Home · Jane Doe”.
const BREAK = /\s+[|–—·•»«~:-]+\s+|\s*[|·•»«]\s*|:\s+|,\s+|\s+\/\s+/;
// Whether a title is the person's name: the whole of it, a part of it set off as above, or the start of
// a part that goes on as theirs (“Jane Doe’s notes”). A name standing anywhere else in a sentence is a
// mention, and a site that mentions them is not thereby theirs.
const namesPerson = (text: string, names: string[]) =>
  clean(text)
    .slice(0, 300)
    .split(BREAK)
    .some((part) => names.some((name) => slug(part) === slug(name) || slug(part).startsWith(slug(name) + '-s-')));
// Whether two names can be one person's: the same family name, and one given name the start of the other
// (“Tom”, “Thomas”). It only keeps an author from being read as somebody else. It ties nothing to anyone.
const mayBeSame = (a: string, b: string) => {
  const [one, two] = [parts(a), parts(b)];
  return one.length >= 2 && two.length >= 2 && one.at(-1) === two.at(-1) && Math.min(one[0].length, two[0].length) >= 2 && (one[0].startsWith(two[0]) || two[0].startsWith(one[0]));
};
const SAYS: Record<NameField, string> = { title: 'title', 'og:title': 'title', 'twitter:title': 'title', 'og:site_name': 'site name' };

// What the head of a homepage says about one handle, for the person the site is already tied to. `names`
// are the full names the caller's chain shows for them: the account's, and the one their profile shows.
// It reads no page and holds every rule above but the address's own, which siteStatesHandle checks.
export function judgeSiteMeta(meta: SiteMeta, about: { site: URL; names: string[]; handle: string }): SiteMetaVerdict {
  const host = bare(about.site.hostname);
  const wanted = xHandle(about.handle)?.toLowerCase();
  const names = about.names.map(clean).filter((name) => parts(name).length >= 2);
  if (!wanted) return nothing('The candidate is not an X handle.');
  if (!names.length) return nothing('No full name was given to look for on the page.');
  if (!meta.complete) return nothing('The page’s head was not read to its end, so what it states is not known whole.');
  const elsewhere = [...meta.addresses, ...(meta.refresh ? [meta.refresh] : [])].some((address) => {
    try {
      return bare(new URL(address, about.site).hostname) !== host;
    } catch {
      return false;
    }
  });
  if (elsewhere) return nothing('The page gives its own address on another site, so it is not read as this site’s own.');
  const stated = [...new Set(meta.handles.map((entry) => entry.handle.toLowerCase()))];
  if (!stated.length) return nothing('The page’s metadata states no X account.');
  // An author who reads as a person, and not as this one.
  const stranger = meta.authors.some((author) => {
    const named = personName(author);
    return Boolean(named) && !names.some((name) => sameName(name, named!) || mayBeSame(name, named!));
  });
  if (stranger) return nothing('The page names somebody else as its author.');
  const called = meta.calls.find((call) => namesPerson(call.value, names));
  const author = meta.authors.find((entry) => names.some((name) => sameName(name, personName(entry) ?? entry)));
  if (!called && !author) return nothing('Nothing in the page’s metadata names them, so the page is not read as theirs.');
  if (stated.length > 1) return nothing('The page’s metadata states more than one X account, and does not say which is theirs.');
  const fields = [...new Set(meta.handles.map((entry) => entry.field))];
  // A site's own account is the person's only where the site is called by their name. A page they wrote
  // on a site called something else may be stating a project's account.
  if (!called && fields.every((field) => field === 'twitter:site')) return nothing('The page states an X account as the site’s own, and the site is not called by their name.');
  const url = about.site.origin + '/';
  if (stated[0] === wanted) {
    const naming = called ? `gives its ${SAYS[called.field]} as “${called.value.slice(0, 80)}”` : `names “${author!.slice(0, 80)}” as its author`;
    return { said: 'theirs', url, fields, shown: `The homepage of ${host} ${naming}, and its metadata (${fields.join(', ')}) states x.com/${meta.handles[0].handle} and no other X account.` };
  }
  // A different account refuses the candidate only when it was plainly made from their name. A template
  // maker's handle left in the tag was not, and says nothing.
  if (names.some((name) => resembles(stated[0], name))) return { said: 'another', url, fields, reason: 'Their own homepage states a different X account in its metadata.' };
  return nothing('The page’s metadata states one other X account, and nothing but the tag ties that account to them.');
}

// ---------------------------------------------------------------- The address
// Hosts where the head of a page is the host's own, whoever's page it is, or where the address and not
// the host says whose page it is. A host of this kind is never read here. A site somebody builds and
// serves under a host's name (a github.io or vercel.app address) is theirs, head included, and is read.
export const SHARED_HOSTS = [
  ...['x.com', 'twitter.com', 'github.com', 'linkedin.com', 'gitlab.com', 'medium.com', 'substack.com', 'dev.to', 'hashnode.dev', 'wordpress.com', 'blogspot.com', 'tumblr.com', 'wixsite.com'],
  ...['linktr.ee', 'bio.link', 'beacons.ai', 'about.me', 'carrd.co', 'notion.site', 'notion.so', 'bsky.app', 'mastodon.social', 'hachyderm.io', 'threads.net', 'instagram.com', 'facebook.com'],
  ...['youtube.com', 'youtu.be', 'twitch.tv', 'stackoverflow.com', 'npmjs.com', 'crates.io', 'keybase.io', 'google.com', 't.co', 'bit.ly', 't.me', 'discord.gg', 'discord.com'],
];
type Homepage = { ok: true; url: URL } | { ok: false; reason: string };
function homepage(site: URL | string, domain: string): Homepage {
  const checked = publicUrl(typeof site === 'string' ? site : site instanceof URL ? site.href : undefined);
  if (!checked.ok) return { ok: false, reason: checked.error };
  const host = bare(checked.url.hostname);
  if (checked.url.pathname !== '/' || checked.url.search) return { ok: false, reason: 'Only the homepage of a site of their own is read here, and this address is a page within a site.' };
  if (SHARED_HOSTS.some((shared) => host === shared || host.endsWith('.' + shared))) return { ok: false, reason: 'The address is on a host many people share, and what such a page states in its metadata is the host’s own.' };
  if (host === domain || host.endsWith('.' + domain)) return { ok: false, reason: 'The address is on the company’s own site, which is not a site of the person’s own.' };
  return { ok: true, url: new URL(checked.url.origin + '/') };
}

// ---------------------------------------------------------------- Reading
// What was read of a homepage in a run, kept on the server that asked for as long as a pass lasts. What
// is kept is the asking itself, so two candidates checked at once wait for one read. A page that could
// not be read is kept as that, and is not asked for twice. A read that was not allowed is forgotten, to
// be asked for again when it may be.
type Reading = { ok: true; meta: SiteMeta; landed?: string } | { ok: false; reason: string; kept: boolean };
const readings = new Map<string, { at: number; reading: Promise<Reading> }>();
const KEPT_MS = 20 * 60_000;
function once(key: string, ask: () => Promise<Reading>): Promise<Reading> {
  const held = readings.get(key);
  if (held && Date.now() - held.at < KEPT_MS) return held.reading;
  for (const [name, entry] of readings) if (Date.now() - entry.at > KEPT_MS || readings.size > 200) readings.delete(name);
  const forget = () => void (readings.get(key)?.reading === reading && readings.delete(key));
  const reading: Promise<Reading> = ask().then(
    (said) => {
      if (!said.ok && !said.kept) forget();
      return said;
    },
    (error) => {
      forget();
      throw error;
    },
  );
  readings.set(key, { at: Date.now(), reading });
  return reading;
}
// Why a run has no read left for this, or nothing when it has: the run is over, this module's own
// allowance is used, or the run's allowance of page reads is.
const spent = (a: Account, runId: string, env: NodeJS.ProcessEnv) => {
  const lookups = a.run.lookups as Lookups;
  if (!open(a) || a.run.id !== runId) return 'No research run is open for this account.';
  if ((lookups.xSiteMetaReads ?? 0) >= siteMetaLimits.reads) return `This run has already read ${siteMetaLimits.reads} homepages for their metadata.`;
  return (lookups.sourceReads ?? 0) >= sourceAllowance(env) ? `This run allows ${sourceAllowance(env)} page reads and has used them.` : '';
};
// Takes one page read from the run's allowance and one from this module's. Empty when both are granted,
// otherwise why not.
async function reserve(account: Account, env: NodeJS.ProcessEnv): Promise<string> {
  // Set afresh each time the change is applied, as any change that reports to its caller must be.
  const out = { why: '' };
  await updateAccount(account.domain, (a) => {
    out.why = spent(a, account.run.id, env);
    if (out.why) return false;
    const lookups = a.run.lookups as Lookups;
    lookups.xSiteMetaReads = (lookups.xSiteMetaReads ?? 0) + 1;
    lookups.sourceReads = (lookups.sourceReads ?? 0) + 1;
  });
  return out.why;
}
async function readHead(account: Account, url: URL, deps: SiteMetaDeps): Promise<Reading> {
  const env = deps.env ?? process.env;
  // What this module would refuse is looked at first, on the record as it stands now, so that a read it
  // will not make takes nothing from the caller's allowance. The caller's is asked next, and then the
  // read is taken, which checks again as it does.
  const now = await readAccount(account.domain);
  const refused = (now ? spent(now, account.run.id, env) : 'No research run is open for this account.') || (deps.allow ? await deps.allow() : '') || (await reserve(account, env));
  if (refused) return { ok: false, reason: refused, kept: false };
  const done = await startStep(account.domain, 'Read ' + canonicalUrl(url).slice(0, 90), publisherOf(url));
  try {
    const page = await deps.readHtml!(url.href);
    const content = typeof page?.content === 'string' ? page.content : '';
    // Eve hands back an answer that was not a success as text that says so, with the status first.
    const status = /^Request failed with status code: (\d{3})/.exec(content)?.[1];
    if (status) throw new Error(`The site answered ${status}`);
    if (page?.contentType && !/html/i.test(page.contentType)) throw new Error('The address did not return a web page');
    if (!content.trim()) throw new Error('The page returned nothing');
    const meta = headMeta(content, Boolean(page.truncated));
    await done('done');
    return { ok: true, meta, landed: typeof page.url === 'string' ? page.url : undefined };
  } catch (error) {
    if (deps.signal?.aborted || (error as Error)?.name === 'AbortError') throw error;
    await done('failed', failure(error));
    return { ok: false, reason: 'Their homepage could not be read: ' + failure(error).replace(/\.$/, '') + '.', kept: true };
  }
}

// Whether the homepage of a site already tied to one person states the suggested handle as theirs.
//   site    the site, as the caller's chain gave it: the address the person's employer-anchored profile links
//   names   the full names that chain shows for them
//   handle  the one handle that was suggested. No other is ever looked for, and none is returned
export async function siteStatesHandle(domain: string, about: { site: URL | string; names: string[]; handle: string }, deps: SiteMetaDeps): Promise<SiteMetaVerdict> {
  const handle = xHandle(about?.handle);
  if (!handle) return nothing('The candidate is not an X handle.');
  const names = (Array.isArray(about.names) ? about.names : []).map(clean).filter((name) => parts(name).length >= 2).slice(0, 4);
  if (!names.length) return nothing('No full name was given to look for on the page.');
  const account = await readAccount(domain);
  if (!account || !open(account)) return unread('No research run is open for this account.');
  const home = homepage(about.site, account.domain);
  if (!home.ok) return nothing(home.reason);
  if (!deps.readHtml) return unread('This check was handed no reader for a page as it was served, and no other fetch is used in its place.');
  const read = await once(account.domain + ' ' + account.run.id + ' ' + bare(home.url.hostname), () => readHead(account, home.url, deps));
  if (!read.ok) return unread(read.reason);
  // A reader that says where it ended up is taken at its word.
  const landed = read.landed ? publicUrl(read.landed) : undefined;
  if (landed?.ok && bare(landed.url.hostname) !== bare(home.url.hostname)) return nothing('The address led to another site, so the page is not read as this site’s own.');
  return judgeSiteMeta(read.meta, { site: home.url, names, handle });
}
