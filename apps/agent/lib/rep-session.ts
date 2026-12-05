// Which person a browser is.
//
// The account pages sit behind the deployment's own protection, which is one password for everyone who
// reviews the app. That says a visitor may read the pages and nothing about who they are, so it is never
// what a send is approved under. The only place this server learns who somebody is, is Slack: a message or
// a click arrives signed, and names the workspace member who made it. Their Gmail sign-in is kept under
// that member (lib/outreach-accounts.ts), and their LinkedIn account is pinned to them.
//
// So a browser becomes a rep's by that rep asking for it in Slack:
//
//   1. The rep asks the app to connect the web app (“connect web”). The app answers with a link only they
//      are shown (lib/slack-outreach.ts). The link carries a code that works once, for ten minutes.
//   2. The rep opens the link and presses the one button on it. The web app hands the code to this server,
//      which takes it in one step with the check that it may be taken, and answers with a session.
//   3. The browser keeps the session in a cookie no script can read. Every later request names it, and this
//      server reads which rep it is from its own record. The web app never names a rep.
//
// A code and a session are long random values, and only their hashes are kept: the store holds nothing
// that opens a session. Nothing here reads a mailbox or writes to a provider.
import { createHash, randomBytes } from 'node:crypto';
import { readDocument, updateDocument } from './store.ts';

// A person in the Slack workspace, from a signed Slack request. The same shape as the Actor a review is
// made for (lib/outreach-accounts.ts), so a rep's session opens exactly the accounts their Slack user has.
export type Rep = { teamId: string; userId: string };
// A link is opened within minutes or not at all.
export const LINK_TTL_MS = 10 * 60_000;
// A browser stays a rep's for a week, or until they unlink it.
export const SESSION_TTL_MS = 7 * 24 * 60 * 60_000;

type Link = { v: 1; rep: Rep; createdAt: string; expiresAt: string; usedAt?: string };
type Session = { v: 1; rep: Rep; createdAt: string; expiresAt: string; endedAt?: string };
const LINKS = 'rep-links';
const SESSIONS = 'rep-sessions';
// 32 random bytes, as they read in an address.
const SECRET = /^[A-Za-z0-9_-]{43}$/;
const secret = () => randomBytes(32).toString('base64url');
const isSecret = (value: unknown): value is string => typeof value === 'string' && SECRET.test(value);
const documentOf = (folder: string, value: string) => `${folder}/${createHash('sha256').update(value).digest('hex').slice(0, 48)}`;
const iso = (ms: number) => new Date(ms).toISOString();
const isRep = (rep: unknown): rep is Rep => {
  const { teamId, userId } = (rep ?? {}) as Partial<Rep>;
  return typeof teamId === 'string' && /^[A-Z0-9]{2,40}$/i.test(teamId) && typeof userId === 'string' && /^[A-Z0-9]{2,40}$/i.test(userId);
};
const live = (record: { expiresAt: string } | null | undefined, nowMs: number) => Boolean(record && nowMs <= Date.parse(record.expiresAt));

// ---------------------------------------------------------------- The link
// Made for the rep a signed Slack request came from, and for nobody else. It opens nothing by itself.
export async function createLink(rep: Rep, nowMs = Date.now()): Promise<{ code: string; expiresAt: string }> {
  if (!isRep(rep)) throw new Error('A link is made for one Slack workspace member.');
  const code = secret();
  const expiresAt = iso(nowMs + LINK_TTL_MS);
  await updateDocument<Link>(documentOf(LINKS, code), (current) => (current ? false : { v: 1, rep: { teamId: rep.teamId, userId: rep.userId }, createdAt: iso(nowMs), expiresAt }));
  return { code, expiresAt };
}
// Whether a code would still be taken. It reads and changes nothing, so the page can say that a link has
// expired before the rep presses anything.
export async function linkStands(code: unknown, nowMs = Date.now()): Promise<boolean> {
  if (!isSecret(code)) return false;
  const link = await readDocument<Link>(documentOf(LINKS, code));
  return Boolean(link && !link.usedAt && live(link, nowMs));
}
// Takes the code and opens a session for its rep. The code is taken in one step with the check that it
// may be, so two requests that carry it open one session between them, and a code used once opens no
// other. The change can be applied more than once (see updateDocument), so each attempt decides afresh.
export async function redeemLink(code: unknown, nowMs = Date.now()): Promise<{ token: string; rep: Rep; expiresAt: string } | null> {
  if (!isSecret(code)) return null;
  const by = secret();
  const taken: { rep: Rep | null } = { rep: null };
  const saved = await updateDocument<Link & { by?: string }>(documentOf(LINKS, code), (current) => {
    taken.rep = null;
    if (!current || current.usedAt || !live(current, nowMs) || !isRep(current.rep)) return false;
    taken.rep = current.rep;
    return { ...current, usedAt: iso(nowMs), by };
  });
  if (!taken.rep || saved?.by !== by) return null;
  const token = secret();
  const expiresAt = iso(nowMs + SESSION_TTL_MS);
  const rep = { teamId: taken.rep.teamId, userId: taken.rep.userId };
  await updateDocument<Session>(documentOf(SESSIONS, token), (current) => (current ? false : { v: 1, rep, createdAt: iso(nowMs), expiresAt }));
  return { token, rep, expiresAt };
}

// ---------------------------------------------------------------- The session
// The rep a session is, or null: no such session, one that has run out, or one the rep ended.
export async function sessionRep(token: unknown, nowMs = Date.now()): Promise<Rep | null> {
  if (!isSecret(token)) return null;
  const session = await readDocument<Session>(documentOf(SESSIONS, token));
  return session && !session.endedAt && live(session, nowMs) && isRep(session.rep) ? { teamId: session.rep.teamId, userId: session.rep.userId } : null;
}
// The rep unlinked the browser. The session opens nothing from then on.
export async function endSession(token: unknown, nowMs = Date.now()): Promise<boolean> {
  if (!isSecret(token)) return false;
  // Whether this call ended it. The change can be applied more than once, so each attempt decides afresh.
  const out = { ended: false };
  await updateDocument<Session>(documentOf(SESSIONS, token), (current) => {
    out.ended = false;
    if (!current || current.endedAt) return false;
    out.ended = true;
    return { ...current, endedAt: iso(nowMs) };
  });
  return out.ended;
}
