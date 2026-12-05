// What the latest research run's searches of Crustdata's index returned, through Deepline, read from the
// saved record for account search (Command-K). The agent makes two such searches for an account
// (searchJobsForRun and searchLinkedinForRun in apps/agent/lib/crust-signals.ts): the job posts the index
// lists under the account's own domain, and the LinkedIn posts and comments under a profile address the
// account holds. It saves each item it kept as a receipt on that account, written from the index's answer
// and never from anything a model wrote (saveReceipts in apps/agent/lib/signals.ts): the item's own
// address, its own words and its day. That the receipt is on this account's record, under that provider's
// name, is what ties the item to the account. Nothing here asks a provider anything.
//
// They are read beside the posts a search of X returned (xPosts in lib/live-model.ts), and by a different
// rule, since they are a different thing. A post on X is somebody's words on a handle this server
// confirmed. A receipt of this provider carries a name and nothing this server can tie to a person on the
// account: the agent matched the author by a profile address, and the receipt does not keep it. So no
// author is read from one. It is a source, named for what it is, and nobody's. The name and the role a
// receipt carries are left on the record and reach no page.
//
// One is read only when all of this holds, and is left out otherwise:
//   - it is this provider's receipt, of a kind this provider's searches save: a job post, a post, a comment.
//     Anything else on the list is not a public item's words, and another provider's is another rule's
//   - it has words, and an https address with no sign-in or port in it
//   - the link a rep is sent to is the item the receipt is held under: the address, in the form the agent
//     compares sources by, is the one saved beside it. Nothing else ties the two
//   - a post or a comment is on LinkedIn, which is the only place this provider's search reads them from
//   - it is not on X. Whose words a post on X is, is xPosts's to say and never this provider's
// An item is held once, by its address. The same words at a second address are two items here, and the
// page makes one source of them (fromLive in lib/live-model.ts).
//
// Nothing else on the record is read: no lookup of a person's contact or identity, no saved search, and
// no step of a run.
import type { LiveAccount } from './live.ts';

// `publisher` is where the item is, as a reader would name it: LinkedIn, or the site's host.
export type CapturedSource = { url: string; canonical: string; kind: 'job' | 'post' | 'comment'; publisher: string; text: string; date?: string };
// The name the agent's searches of the index save their receipts under (CRUST_SOURCE in
// apps/agent/lib/crust-signals.ts), and the kinds they save (CrustSource there).
const CRUST_RECEIPT = 'Crustdata, through Deepline';
const KINDS = ['job', 'post', 'comment'] as const;
// The most of one item's words a receipt holds (saveReceipts). A longer text is not one the agent saved.
const RECEIPT_TEXT = 4000;
// The address a receipt is held under: the host and path, without what only tracks a visit. It is the
// agent's own rule (canonicalUrl in apps/agent/lib/signals.ts), kept word for word, so an address the
// agent saved reads the same here.
const TRACKING = /^(utm_|ref$|ref_|fbclid$|gclid$|mc_|igshid$|trk$|trackingid$|s$|t$|source$|share)/i;
const hostOf = (link: URL) => link.hostname.toLowerCase().replace(/^(www|mobile|m)\./, '').replace(/^twitter\.com$/, 'x.com');
function heldUnder(link: URL) {
  const kept = [...link.searchParams.entries()].filter(([name]) => !TRACKING.test(name)).sort(([a], [b]) => a.localeCompare(b));
  const query = new URLSearchParams(kept).toString();
  return hostOf(link) + link.pathname.replace(/\/+$/, '') + (query ? '?' + query : '');
}

export function sourceReceipts(account: LiveAccount): CapturedSource[] {
  const found = new Map<string, CapturedSource>();
  for (const receipt of account.signals?.receipts ?? []) {
    if (receipt?.provider !== CRUST_RECEIPT) continue;
    const kind = KINDS.find((name) => name === receipt.kind);
    if (!kind || typeof receipt.canonical !== 'string' || typeof receipt.text !== 'string') continue;
    const text = receipt.text.trim().slice(0, RECEIPT_TEXT).trimEnd();
    // Only an https address is ever made a link, and an item is held once, by its address.
    if (!text || typeof receipt.url !== 'string' || !/^https:\/\/\S+$/.test(receipt.url) || found.has(receipt.canonical)) continue;
    let link: URL;
    try {
      link = new URL(receipt.url);
    } catch {
      continue;
    }
    if (link.username || link.password || link.port || heldUnder(link) !== receipt.canonical) continue;
    const host = hostOf(link);
    const linkedin = host === 'linkedin.com' || host.endsWith('.linkedin.com');
    if (host === 'x.com' || (kind !== 'job' && !linkedin)) continue;
    found.set(receipt.canonical, { url: receipt.url, canonical: receipt.canonical, kind, publisher: linkedin ? 'LinkedIn' : host, text, ...(typeof receipt.date === 'string' && receipt.date ? { date: receipt.date } : {}) });
  }
  // The latest first. The provider dates every item it returns, so one with no day is not expected, and would come last.
  return [...found.values()].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
}
