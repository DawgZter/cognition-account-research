// Which GitHub accounts stand as the company's own. It is one rule, and both things that ask read it:
// whether a repository can be cited as the company's (lib/signals.ts), and whose public members a
// person's GitHub profile is looked for among (lib/x-identity.ts). Nothing here fetches anything.
//
// A page on the company's own site links to GitHub for many reasons. It links the company's organisation.
// It also links the profile of somebody who contributed, a project the company depends on, and a sample
// kept in somebody else's account. The link looks the same each time, so a link by itself says only that
// the company pointed there. An account it points to is a candidate, and it stands as the company's on
// one of two things:
//
//   profile   GitHub returns an organisation by that name, and its profile gives the account's domain as
//             its website. This is GitHub's own answer, and it needs nothing else.
//   site      a page on the company's own site links to the account, and the account carries the
//             company's name or domain, as an organisation of its own does and a contributor, a
//             dependency or somebody else's sample does not. Neither half is enough alone: a namesake
//             carries the name, and anything at all can be linked.
//
// A saved record says which of the two was found when it was written (`confirmed`, in lib/store.ts). It
// is read through this rule and never by that word alone, because a record written before this rule says
// `site` for every account a company page linked. Those records are left exactly as they were saved. One
// whose account does not carry the company's name is read as a candidate again: nothing ties it to the
// company until read_github finds the domain on its profile.
import type { Account, GithubOrg } from './store.ts';
import { companyLike, githubLogin, type Company } from './x-handles.ts';

// The company an account record is for, as the name rule takes it.
export const companyOf = (account: Pick<Account, 'domain' | 'identity'>): Company => ({ domain: account.domain, name: account.identity?.name });

// Whether a GitHub account's name is the company's: its name or its domain, written as companies write
// them, alone or with a usual prefix or suffix (companyLike in lib/x-handles.ts). The whole name has to be
// that, so a repository or a person whose name only starts the same way does not match. GitHub names take
// hyphens where the names that rule was written for take none, so they are compared without them.
export const carriesCompanyName = (name: string, company: Company): boolean => companyLike(name.replace(/-/g, ''), company);

// What ties a saved account to the company today, or undefined when nothing does.
export function orgStanding(org: Pick<GithubOrg, 'name' | 'confirmed'>, company: Company): GithubOrg['confirmed'] {
  if (org.confirmed === 'profile') return 'profile';
  return org.confirmed === 'site' && carriesCompanyName(org.name, company) ? 'site' : undefined;
}

// The accounts a record holds that stand as the company's. Those GitHub's own profile ties to the company
// come first, so a reader that takes only the first few takes the firmest.
export function ownedOrgs(account: Pick<Account, 'domain' | 'identity' | 'signals'>): GithubOrg[] {
  const company = companyOf(account);
  const held = (account.signals?.orgs ?? []).filter((org) => orgStanding(org, company));
  return [...held.filter((org) => org.confirmed === 'profile'), ...held.filter((org) => org.confirmed !== 'profile')];
}

// An address on github.com itself, and the account it is in. Another GitHub host is not read: its first
// path segment is a language, an API route or a gist's owner, and none of those is an account linked here.
const LINKED = /(?<![\w.-])(?:www\.)?github\.com\/([A-Za-z0-9][A-Za-z0-9-]{0,38})(?=[/?#)\s"'<>\]]|$)/gi;
// Paths GitHub serves files from, which are nobody's account: the pictures it draws for accounts that
// have none, and what people attach to issues.
const SERVED = new Set(['identicons', 'users', 'user-attachments']);
// The GitHub accounts a page links, in the order it links them and in lower case: the account each address
// is in, whether the address is the account's own page, a repository or a file. GitHub's own pages are
// left out. This says where the page points and nothing about whose any of them is.
export function linkedAccounts(text: string): string[] {
  const names = [...text.matchAll(LINKED)].map((match) => match[1].toLowerCase());
  return [...new Set(names)].filter((name) => !SERVED.has(name) && githubLogin('https://github.com/' + name) !== undefined);
}
