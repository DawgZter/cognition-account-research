// Which X accounts a page of the company's own site ties to the company, and which to each person it
// names. Nothing here fetches anything or knows about an account record: it reads the text of one page,
// as markdown, and says what the page itself shows. lib/x-signals.ts reads the page and decides what to keep.
//
// A team page lists many people, so a handle is a person's only when the page's own layout puts it with
// that one name:
//   card   the link sits under a line that is a person's name (a heading, a bold line, a line by itself),
//          before the next name, heading or rule, and within a few lines of it
//   row    the link is in the list item or table row that starts with the name
//   label  the link's own text is the name
// and only when that block holds no second X account, the handle is linked nowhere else on the page, and
// the block is not a run of the site's own navigation. The handle is always read from where the link
// points, never from its text.
//
// A handle is the company's when it carries the company's name or domain, or when it is the one X account
// the page links as the site's own ("Twitter", "X", an icon) outside every person's block. Whatever fits
// neither is returned as unattributed, with the reason, and is nobody's.
import { xHandle } from './x-search.ts';

const slug = (value: string) => value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const sameName = (a: string, b: string) => slug(a) !== '' && slug(a) === slug(b);
// The words of a piece of markdown, without its links, images and emphasis.
const plain = (markdown: string) =>
  markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\\(.)/g, '$1')
    .replace(/[*_`~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// ---------------------------------------------------------------- Links
// Paths on X that are not anybody's profile, and names a site template leaves in place of a real one.
const NOT_PROFILES = new Set(['i', 'intent', 'share', 'home', 'search', 'hashtag', 'explore', 'settings', 'login', 'signup', 'privacy', 'tos', 'about', 'compose', 'messages', 'notifications', 'download', 'jobs', 'account', 'help', 'logout', 'widgets', 'oauth', 'twitter', 'x', 'username']);
// The handle a link leads to: a profile address, or a follow button. A link to a post, a search or a
// share box names nobody's profile.
export function profileHandle(address: string): string | undefined {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return undefined;
  }
  if (!/^(?:www\.|mobile\.)?(?:x|twitter)\.com$/i.test(url.hostname)) return undefined;
  const path = url.pathname.split('/').filter(Boolean);
  if (path[0] === 'intent' && (path[1] === 'follow' || path[1] === 'user')) return xHandle(url.searchParams.get('screen_name'));
  if (path.length !== 1) return undefined;
  const handle = xHandle(path[0]);
  return handle && !NOT_PROFILES.has(handle.toLowerCase()) ? handle : undefined;
}

// ---------------------------------------------------------------- Names
const PARTICLES = new Set(['de', 'del', 'della', 'der', 'den', 'van', 'von', 'da', 'dos', 'das', 'di', 'du', 'la', 'le', 'bin', 'ibn', 'al', 'el', 'ter', 'ten', 'y', 'e', 'af', 'av', 'st']);
// Words a page puts in headings and navigation, and job titles. A line holding one is not a person's name.
const NOT_NAMES = new Set(
  (
    'follow us our the team teams about contact company careers career jobs news blog press social connect connected stay join meet leadership founders board investors advisors advisers people ' +
    'product products updates solutions resources support legal privacy terms policy cookie cookies settings service services community developers developer docs documentation get started learn more read sign log home pricing ' +
    'customers partners events media links quick twitter linkedin github youtube facebook instagram discord slack mastodon bluesky threads newsletter subscribe engineering design marketing sales operations management ' +
    'executive directors and with for we are who what why how all rights reserved copyright inc llc ltd open source new latest featured popular recent view see back next previous menu navigation footer header search login ' +
    'account help center status security trust brand kit story mission values vision culture office offices headquarters ceo cto cfo coo cpo cmo vp svp evp founder cofounder engineer director head chief officer president ' +
    'manager lead principal staff senior software platform in on of to at by x'
  ).split(' '),
);
// A person's name as a page shows it at the head of a line: "Jane Doe", "Jane Doe, CTO", "Dr. Jane Doe – CTO".
// Two to five words, each capitalised or a particle such as "van", and none of them a navigation word or a
// job title. Undefined for anything else. It does not know who anybody is: "San Francisco" passes, which is
// why a name alone never ties a handle to a person (see memberRefusal).
export function personName(raw: string): string | undefined {
  const head = plain(raw)
    .replace(/^(?:dr|prof|mr|mrs|ms|mx)\.?\s+/i, '')
    .split(/\s[–—|·•:-]\s|[,(|:]|\s@|\s\/\s/)[0]
    .trim();
  if (head.length < 3 || head.length > 60) return undefined;
  const words = head.split(' ');
  if (words.length < 2 || words.length > 5 || PARTICLES.has(words[0].toLowerCase())) return undefined;
  let capitalised = 0;
  for (const word of words) {
    const lower = word.toLowerCase();
    if (NOT_NAMES.has(lower) || NOT_NAMES.has(lower.replace(/[.'’-]/g, ''))) return undefined;
    if (PARTICLES.has(lower)) continue;
    if (!/^\p{Lu}[\p{L}\p{M}'’.-]*$/u.test(word)) return undefined;
    capitalised++;
  }
  return capitalised >= 2 ? head : undefined;
}
// Whether a handle looks like it was made from the name: it holds the first or last name, or it is the
// initials. Supporting evidence, never proof.
export function resembles(handle: string, name: string): boolean {
  const letters = handle.toLowerCase().replace(/[^a-z]/g, '');
  const words = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const initials = words.map((word) => word[0]).join('');
  return words.some((word) => word.length >= 3 && !PARTICLES.has(word) && letters.includes(word)) || (initials.length >= 3 && letters === initials);
}

// ---------------------------------------------------------------- The company's own handle
export type Company = { domain: string; name?: string };
const BEFORE = 'get|try|use|join|with|hello|team|the|go|we|weare|at|by';
const AFTER = 'hq|app|inc|io|ai|dev|eng|engineering|labs|lab|team|official|status|support|news|oss|tech|co|com|cloud|code|data|security|devs|developers|careers|jobs|help|design|research|community|opensource|corp|group|global|us|uk|eu|hi';
// Whether a handle is the company's name or domain, as companies write them on X: the name alone, with a
// usual prefix or suffix ("get…", "…hq", "…eng"), or with its own domain ending ("…dotdev"). The whole
// handle has to be that, so a person whose name starts the same way does not match.
export function companyLike(handle: string, company: Company): boolean {
  const labels = company.domain.toLowerCase().split('.');
  const ending = labels.slice(1).join('').replace(/[^a-z0-9]/g, '');
  const named = slug(company.name ?? '').replace(/-(?:inc|llc|ltd|limited|corp|corporation|gmbh|co|company|plc|ag|bv|sa)$/, '');
  const names = [labels[0], named].map((name) => name.replace(/[^a-z0-9]/g, '')).filter((name) => name.length >= 2);
  const given = handle.toLowerCase().replace(/_/g, '');
  return names.some((name) => new RegExp(`^(?:${BEFORE})?${name}(?:dot)?(?:${AFTER}${ending ? '|' + ending : ''})?$`).test(given));
}

// ---------------------------------------------------------------- A page
export type PageTie = 'label' | 'row' | 'card';
// One handle the page's layout puts with one name. `open` is a block nothing on the page closes: the last
// one, which can run into the footer. `section` is the heading the block sits under, such as "Investors".
export type PageMember = { name: string; handle: string; tie: PageTie; shown: string; section?: string; open: boolean; resembles: boolean };
export type PageHandles = {
  // "name": the handle carries the company's name or domain. "site_link": the one X account the page links as the site's own.
  account: { handle: string; why: 'name' | 'site_link'; shown: string }[];
  members: PageMember[];
  unattributed: { handle: string; near?: string; reason: string; shown: string }[];
};
type Card = { name: string; kind: 'heading' | 'bold' | 'plain' | 'item' | 'row'; at: number; indent: number; section?: string; lines: number; open: boolean };
type Mention = { handle: string; line: number; label: string; card?: Card; state: 'tied' | 'free' | 'nav' | 'conflict'; name?: string; tie?: PageTie };

// How many lines of text under a name still count as that person's block.
const CARD_LINES = 8;
// A link and its text, which may be an image. An image by itself is not a link.
const LINK = /(?<!!)\[((?:!\[[^\]]*\]\([^)]*\)|[^\]])*)\]\(\s*<?([^)\s>]+)>?[^)]*\)/g;
const BARE = /https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/[^\s)>\]"']*/gi;
// What a site calls the link to its own account. A link whose text is a name or a handle is not one of these.
const SOCIAL = /^(?:(?:x|twitter|x twitter|twitter x|x formerly twitter|x com|twitter com)(?: (?:icon|logo|link|profile|account|page))?|follow(?: us)?(?: on)? (?:x|twitter)|follow us)?$/;
const social = (label: string) => SOCIAL.test(label.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim());
const NON_STAFF = /investor|backed|backer|angel|advisor|adviser|board|customer|testimonial|partner|alumni|contributor|community|friend|press|wall of love|loved by|what people say|portfolio|speaker|guest|sponsor/i;

// The accounts of one service that a page links, read by the rules above. X is the service these rules
// were written for. A team page links each person's GitHub account in the same blocks, and it is read
// the same way, so that an account a page puts under one name is that person's by the page's own layout.
//   on, bare   a line that may link such an account, and an address written out with no link around it
//   idOf       the account an address leads to, or nothing when it is not an account's own page
//   words      what a link's text calls the service, as it follows a name: “Jane Doe on X”
//   own        whether an account is the company's own, which is never a person's
//   social     whether a link's text is how a site names its own account there
type Service = { host: string; on: RegExp; bare: RegExp; idOf: (address: string) => string | undefined; words: string; own: (id: string, company: Company) => boolean; social: (label: string) => boolean };
const X_SERVICE: Service = { host: 'x.com', on: /(?:x|twitter)\.com\//i, bare: BARE, idOf: (address) => profileHandle(address), words: 'x|twitter', own: (id, company) => companyLike(id, company), social };

// Paths on GitHub that are not anybody's account.
const NOT_ACCOUNTS = new Set(
  'about apps blog collections codespaces contact copilot customer-stories enterprise events explore features issues join login logout marketplace new notifications orgs organizations pricing pulls readme search security sessions settings signup site sponsors team topics trending'.split(' '),
);
// The account a link leads to on GitHub: its own page and nothing below it. A repository, an
// organisation's listing or a page of GitHub's own names nobody's account.
export function githubLogin(address: string): string | undefined {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return undefined;
  }
  if (!/^(?:www\.)?github\.com$/i.test(url.hostname)) return undefined;
  const path = url.pathname.split('/').filter(Boolean);
  if (path.length !== 1 || !/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(path[0])) return undefined;
  return NOT_ACCOUNTS.has(path[0].toLowerCase()) ? undefined : path[0];
}
const GITHUB_SOCIAL = /^(?:github(?: (?:icon|logo|link|profile|account|page|com))?|follow(?: us)? on github)?$/;
// The GitHub accounts a page of the company's own site puts under one person's name. `orgs` are the
// organisations the account holds as the company's, in lower case: an organisation is not a person.
// Only `members` is a tie. A member's `handle` is the account's login.
export function readPageGithub(markdown: string, company: Company, orgs: string[] = []): PageHandles {
  return readPageLinks(markdown, company, {
    host: 'github.com',
    on: /github\.com\//i,
    bare: /https?:\/\/(?:www\.)?github\.com\/[^\s)>\]"']*/gi,
    idOf: githubLogin,
    words: 'github',
    own: (id, owner) => orgs.includes(id.toLowerCase()) || companyLike(id.replace(/-/g, ''), owner),
    social: (label) => GITHUB_SOCIAL.test(label.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()),
  });
}

export function readPageHandles(markdown: string, company: Company): PageHandles {
  return readPageLinks(markdown, company, X_SERVICE);
}
function readPageLinks(markdown: string, company: Company, service: Service): PageHandles {
  const lines = markdown.split(/\r?\n/).slice(0, 4000);
  const cardOf: (Card | undefined)[] = [];
  const sectionOf: (string | undefined)[] = [];
  const cards: Card[] = [];
  let current: Card | undefined;
  let section: string | undefined;
  // The last line that closes a block: a heading, a rule or a name.
  let boundary = -1;
  const named = (text: string) => {
    const name = personName(text);
    return name && !sameName(name, company.name ?? '') ? name : undefined;
  };
  for (let at = 0; at < lines.length; at++) {
    const body = lines[at].trim();
    if (!body) continue;
    const indent = lines[at].match(/^[ \t]*/)![0].replace(/\t/g, '    ').length;
    const under = (lines[at + 1] ?? '').trim();
    const atx = body.match(/^(#{1,6})\s+(.*?)\s*#*$/);
    // A line underlined with === or --- is a heading too.
    const setext = !atx && body.length <= 80 && /^(?:={2,}|-{3,})$/.test(under) && !/^(?:[-*+]|\d{1,3}[.)])\s|^\||^(?:={2,}|-{3,})$/.test(body);
    const heading = atx ? atx[2] : setext ? body : undefined;
    const rule = heading === undefined && /^([-*_])(?:\s*\1){2,}$/.test(body);
    const item = heading === undefined && !rule ? body.match(/^(?:[-*+]|\d{1,3}[.)])\s+(.*)$/) : null;
    const row = heading === undefined && !rule && !item && /^\|.*\|$/.test(body);
    const bold = heading === undefined && !rule && !item && !row ? body.match(/^(?:\*\*|__)(.+?)(?:\*\*|__)$/) : null;
    const kind: Card['kind'] = heading !== undefined ? 'heading' : item ? 'item' : row ? 'row' : bold ? 'bold' : 'plain';
    const words = plain(body);
    let name: string | undefined;
    if (heading !== undefined) name = named(heading);
    else if (item) name = named(item[1]);
    else if (row) name = named(body.split('|').map((cell) => cell.trim()).find(Boolean) ?? '');
    else if (bold) name = named(bold[1]);
    // A short line that is a name and nothing else. A sentence that starts with one is not a block's name.
    else if (!rule && words.length <= 80 && !/[.!?]$/.test(words)) name = named(body);

    if (heading !== undefined || rule) {
      boundary = at;
      current = undefined;
      if (heading !== undefined && !name) section = plain(heading).slice(0, 80) || undefined;
    }
    if (name) {
      boundary = at;
      current = { name, kind, at, indent, section, lines: 0, open: false };
      cards.push(current);
    } else if (current && !rule) {
      // A list item or a table row holds its own line and what is indented under it. Any other block runs
      // for a few lines of text.
      if (current.kind === 'item' || current.kind === 'row' ? indent <= current.indent : ++current.lines > CARD_LINES) current = undefined;
    }
    cardOf[at] = current;
    sectionOf[at] = section;
    if (setext) at++;
  }
  for (const card of cards) card.open = card.kind !== 'item' && card.kind !== 'row' && card.at >= boundary;

  // Whether the lines around a link also link to other pages of the site, as a footer or a menu does. A
  // link to the person's own page, which carries their name, does not count.
  const firstParty = (target: string) => {
    if (/^(?:#|mailto:|tel:|javascript:|data:)/i.test(target)) return false;
    if (!/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(target)) return true;
    try {
      const host = new URL(target, 'https://' + company.domain).hostname.toLowerCase().replace(/^www\./, '');
      return host === company.domain || host.endsWith('.' + company.domain);
    } catch {
      return false;
    }
  };
  const navigation = (at: number, name: string) => {
    const words = slug(name).split('-').filter((word) => word.length >= 3);
    let [from, to] = [at, at];
    while (from > 0 && at - from < 6 && lines[from - 1].trim()) from--;
    while (to < lines.length - 1 && to - at < 6 && lines[to + 1].trim()) to++;
    for (const line of lines.slice(from, to + 1))
      for (const match of line.matchAll(LINK)) if (!service.idOf(match[2]) && firstParty(match[2]) && !words.some((word) => match[2].toLowerCase().includes(word))) return true;
    return false;
  };

  const mentions: Mention[] = [];
  // A link's text that names the person and then the service: “Jane Doe on X”, “Jane Doe’s X”.
  const [onService, ownService] = [new RegExp(`(?:['’]s)?\\s+(?:on|at)\\s+(?:${service.words})\\b.*$`, 'i'), new RegExp(`['’]s\\s+(?:${service.words})\\b.*$`, 'i')];
  const mention = (handle: string, line: number, rawLabel: string) => {
    const label = plain(rawLabel.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1'));
    const card = cardOf[line];
    const labelled = personName(label.replace(onService, '').replace(ownService, ''));
    const found: Mention = { handle, line, label, card, state: 'free' };
    if (card && labelled && !sameName(labelled, card.name)) Object.assign(found, { state: 'conflict', name: card.name });
    else if (card && card.kind !== 'item' && card.kind !== 'row' && navigation(line, card.name)) Object.assign(found, { state: 'nav', name: card.name });
    else if (card) Object.assign(found, { state: 'tied', name: card.name, tie: card.kind === 'item' || card.kind === 'row' ? 'row' : 'card' });
    else if (labelled && !sameName(labelled, company.name ?? '')) Object.assign(found, { state: 'tied', name: labelled, tie: 'label' });
    mentions.push(found);
  };
  lines.forEach((line, at) => {
    if (!service.on.test(line)) return;
    let rest = line;
    for (const match of line.matchAll(LINK)) {
      rest = rest.replace(match[0], ' ');
      const handle = service.idOf(match[2]);
      if (handle) mention(handle, at, match[1]);
    }
    for (const match of rest.matchAll(service.bare)) {
      const handle = service.idOf(match[0].replace(/[.,;:!?]+$/, ''));
      if (handle) mention(handle, at, '');
    }
  });

  // The words the handle was found beside: the name over the block, then the line the link is on.
  const said = (line: number) => plain(lines[line]).replace(/^(?:#{1,6}|[-*+]|\d{1,3}[.)])\s+/, '');
  const shown = (found: Mention) => {
    const where = found.card && found.card.at !== found.line ? said(found.card.at).slice(0, 90) + ' … ' : '';
    return `${where}${said(found.line).slice(0, 110) || 'A link with no text'} → ${service.host}/${found.handle}`;
  };
  const byHandle = new Map<string, Mention[]>();
  for (const found of mentions) byHandle.set(found.handle.toLowerCase(), [...(byHandle.get(found.handle.toLowerCase()) ?? []), found]);
  // The accounts each block links, leaving the company's own aside.
  const inCard = new Map<Card, Set<string>>();
  for (const found of mentions) if (found.state === 'tied' && found.card && !service.own(found.handle, company)) inCard.set(found.card, (inCard.get(found.card) ?? new Set<string>()).add(found.handle.toLowerCase()));

  const result: PageHandles = { account: [], members: [], unattributed: [] };
  const siteLinks: { handle: string; shown: string }[] = [];
  for (const list of byHandle.values()) {
    const { handle } = list[0];
    if (service.own(handle, company)) {
      result.account.push({ handle, why: 'name', shown: shown(list[0]) });
      continue;
    }
    const tied = list.filter((found) => found.state === 'tied');
    const free = list.filter((found) => found.state === 'free');
    const names = new Set(tied.map((found) => slug(found.name!)));
    const near = list.find((found) => found.name)?.name;
    const leave = (reason: string) => void result.unattributed.push({ handle, near, reason, shown: shown(list[0]) });
    if (list.some((found) => found.state === 'conflict')) leave(`The link’s own text names someone other than “${near}”, whose block it sits in.`);
    else if (tied.length === list.length && names.size === 1) {
      if (tied.some((found) => found.card && inCard.get(found.card)!.size > 1)) leave(`The block for “${near}” links more than one ${service === X_SERVICE ? 'X' : 'such'} account, so the page does not say which is theirs.`);
      else {
        // The layout is the stronger tie. A link's own text is used when there is nothing else.
        const first = tied.find((found) => found.tie !== 'label') ?? tied[0];
        result.members.push({ name: first.name!, handle, tie: first.tie!, shown: shown(first), section: first.card?.section ?? sectionOf[first.line], open: Boolean(first.card?.open), resembles: resembles(handle, first.name!) });
      }
    } else if (names.size > 1) leave('The page links it under more than one name.');
    else if (tied.length) leave(`It is linked under “${near}” and also elsewhere on the page, so the page does not say whose it is.`);
    else if (free.some((found) => service.social(found.label))) siteLinks.push({ handle, shown: shown(free.find((found) => service.social(found.label))!) });
    else if (free.length) leave('The page links to it with nothing that ties it to the company or to a named person.');
    else leave(`It sits among the site’s own links under “${near}”, so it may be the site’s or theirs.`);
  }
  // One account linked as the site's own is the company's. Several, none carrying its name, are not told apart.
  if (siteLinks.length === 1) result.account.push({ ...siteLinks[0], why: 'site_link' });
  else for (const link of siteLinks) result.unattributed.push({ ...link, reason: 'The page links several X accounts as the site’s own, and none carries the company’s name.' });
  result.members = result.members.slice(0, 80);
  return result;
}

// Why a handle the page puts with a name is still not kept as that person's, or undefined when it is.
// The page's layout is one piece of evidence. A second has to agree with it: the account already holds
// someone by that name, or the handle was plainly made from the name.
//   known  somebody on the account (a person found for it, its roster or its reporting tree) carries the name
export function memberRefusal(member: PageMember, known: boolean): string | undefined {
  if (member.section && NON_STAFF.test(member.section)) return `The page lists “${member.name}” under “${member.section}”, which is not the company’s staff.`;
  if (member.tie === 'label' && !known) return `Only the link’s own text names “${member.name}”, and nobody on the account carries that name. A mention is not a place on the team.`;
  if (!known && !member.resembles) return `“${member.name}” is not a name on the account, and the handle does not resemble it. The line above the link may not be a person at all.`;
  if (member.open && !member.resembles) return `The block for “${member.name}” is the last on the page and nothing closes it, so the link may belong to the page’s footer. The handle does not resemble the name.`;
  return undefined;
}
