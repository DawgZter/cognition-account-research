// What the app can say of an account from its domain alone: the domain a typed address names, and the mark
// the account is drawn with before anything about it is researched. Nothing here reads the store or the
// server, so the entry form in the browser goes by the same rules the pages do.

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
// Mirrors the agent's rule, so the address a rep lands on is the one the agent stores under.
export function normalizeDomain(input: unknown): string | null {
  if (typeof input !== 'string' || !input.trim()) return null;
  let host = input.trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
  if (host.includes('@')) host = host.slice(host.lastIndexOf('@') + 1);
  host = host.split(/[/?#]/)[0].replace(/:\d+$/, '').replace(/\.$/, '').replace(/^www\./, '');
  const labels = host.split('.');
  return labels.length >= 2 && host.length <= 253 && labels.every((label) => LABEL.test(label)) && /^[a-z]{2,}$/.test(labels.at(-1)!) ? host : null;
}

// The Logo Link service needs a public client id. Without one nothing has a logo, and every mark is a letter.
// The server reads the id here and hands it to the entry form, so the form asks for a logo exactly when
// the account's own page would.
export const logoClient = (): string | undefined => process.env.NEXT_PUBLIC_LOGO_CLIENT_ID || undefined;
export const logoLink = (client: string | undefined, domain: string): string | undefined =>
  client ? `https://logos.context.dev/?${new URLSearchParams({ publicClientId: client, domain, type: 'icon', theme: 'light' })}` : undefined;

// Sites whose own favicon is used where Logo Link supplies a wordmark.
const OWN_ICONS: Record<string, string> = { 'chainguard.dev': '/chainguard-icon.png', 'turso.tech': '/turso-icon.png' };
// The logo an account at this domain is drawn with, or none when there is no client id for the service.
export function domainLogo(domain: string, client: string | undefined): string | undefined {
  return OWN_ICONS[domain.toLowerCase().replace(/^www\./, '')] ?? logoLink(client, domain);
}
// The letter that stands in for a logo while nothing but the domain is known.
export const domainLetter = (domain: string) => (domain.match(/[\p{L}\p{N}]/u)?.[0] ?? '?').toUpperCase();
