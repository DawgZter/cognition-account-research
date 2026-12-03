// A rep can paste a bare domain, a URL or a work email. Everything downstream keys on the bare host.
export type DomainResult = { ok: true; domain: string } | { ok: false; error: string };

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function normalizeDomain(input: unknown): DomainResult {
  if (typeof input !== 'string' || !input.trim()) return { ok: false, error: 'Enter a company domain, such as vercel.com.' };
  let host = input.trim().toLowerCase();
  host = host.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
  if (host.includes('@')) host = host.slice(host.lastIndexOf('@') + 1);
  host = host.split(/[/?#]/)[0].replace(/:\d+$/, '').replace(/\.$/, '').replace(/^www\./, '');
  const labels = host.split('.');
  if (labels.length < 2 || host.length > 253 || !labels.every((label) => LABEL.test(label)) || !/^[a-z]{2,}$/.test(labels.at(-1)!))
    return { ok: false, error: `“${input.trim().slice(0, 80)}” is not a company domain. Use a form such as vercel.com.` };
  return { ok: true, domain: host };
}

// ---------------------------------------------------------------- Session addresses
// Each account has one agent session, reached by an address. On a local server the address is the domain,
// so a refresh continues the session that researched the account. On a deployed server a session stays on
// the deployment that started it for as long as it holds its address, so an address that was only the
// domain would send every later refresh to the release that first saw the account, with that release's
// code and settings. There the address carries the deployment too: a refresh within a release continues
// the account's session, and the first run after a new release starts a session on that release.
// The account record is stored under the domain alone, so the page and its history are the same across releases.
const safeRelease = (value: string | undefined) => (value ?? '').trim().replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 96);
// The deployment this server is, in characters safe for an address. Empty anywhere but a deployment.
export const releaseId = (env: NodeJS.ProcessEnv = process.env) => (env.VERCEL ? safeRelease(env.VERCEL_DEPLOYMENT_ID) || safeRelease(env.VERCEL_URL) : '');
export function sessionAddress(domain: string, env: NodeJS.ProcessEnv = process.env) {
  const release = releaseId(env);
  return release ? `${domain}@${release}` : domain;
}
// The account an address is for, whichever form it has. A domain never contains "@", so the split is exact.
export function domainOfAddress(address: unknown): string | null {
  if (typeof address !== 'string' || !address) return null;
  let host = address.split('@')[0];
  try {
    host = decodeURIComponent(host);
  } catch {
    /* Not encoded. Use it as written. */
  }
  const result = normalizeDomain(host);
  return result.ok && result.domain === host.toLowerCase() ? result.domain : null;
}

// Compares a provider's website field with the requested domain. Only an exact host match counts.
export const sameSite = (website: unknown, domain: string) => {
  const result = normalizeDomain(website);
  return result.ok && result.domain === domain;
};
