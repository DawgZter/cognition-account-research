// Whose mailbox and whose LinkedIn. Outreach leaves from the account of the rep who approved it and from
// no other, so each provider is reached as one Slack user:
//
//   Gmail     Each rep signs in to their own Google account through Vercel Connect, and Connect keeps
//             the grant under that Slack user and nobody else. A token is asked for as that user each
//             time, and the mailbox it opens is read from Gmail itself, never assumed.
//   LinkedIn  Each rep's LinkedIn is connected in UniPile, and the operator pins that UniPile account to
//             the rep's Slack id (LINKEDIN_ACCOUNTS). The account is read from UniPile before every use:
//             it has to be that account, a LinkedIn one, working and not locked, and UniPile is asked
//             whose LinkedIn it is. That name is what the rep is shown as the sender. A pin can also say
//             whose it should be, and one that then opens another member's account is refused, so a
//             mistake in the setting cannot send from someone else's profile.
//
// There is no shared sender and no default one. A rep with no grant, or no pin, has nothing to send from,
// and is told so. Nothing here reads a message or a draft, and nothing here writes to a provider.
import { GMAIL_SCOPES, gmailClient, isAddress, type GmailClient, type Http } from './gmail.ts';
import { isAccountId, linkedinSlug, sameName, unipileClient, unipileConfig, type UnipileClient } from './unipile.ts';

// A person in the Slack workspace, from a signed Slack request.
export type Actor = { teamId: string; userId: string };
// How Vercel Connect knows that person. A grant made under it can be read under it and under nothing else.
export const subjectOf = (actor: Actor) => ({ type: 'user' as const, id: `slack:${actor.teamId}:${actor.userId}`, issuer: `slack:${actor.teamId}` });

// ---------------------------------------------------------------- Settings
const listed = (value: string | undefined) => (value ?? '').split(/[\s,]+/).filter(Boolean);
// A pin is <Slack user id>=<UniPile account id>, such as U0123ABCD=acc_x1y2z3. Pins are separated by
// commas, semicolons or lines, and plain ones by spaces too. A pin may end in =<whose LinkedIn it is>, as
// the public name in their profile address or the name on the profile. A name can hold a space, so such a
// pin stands alone between commas, semicolons or line ends. Anything that is not an id where an id
// belongs is not a pin, and its rep has no LinkedIn here.
export type LinkedinPin = { accountId: string; expected?: string };
function linkedinPins(value: string | undefined) {
  const pins = new Map<string, LinkedinPin>();
  for (const segment of (value ?? '').split(/[\n,;]+/)) {
    const words = segment.trim().split(/\s+/).filter(Boolean);
    // Several plain pins with spaces between them, or one pin, which may carry a name.
    for (const entry of words.every((word) => word.split('=').length === 2) ? words : [segment]) {
      const [user, accountId, ...rest] = entry.split('=').map((piece) => piece.trim());
      const expected = rest.join('=').replace(/\s+/g, ' ').trim();
      if (/^[UW][A-Z0-9]{6,}$/i.test(user ?? '') && isAccountId(accountId)) pins.set(user.toUpperCase(), { accountId, ...(expected ? { expected } : {}) });
    }
  }
  return pins;
}
// Names only. No value of a setting is ever shown or logged.
export function outreachSettings(env: NodeJS.ProcessEnv = process.env) {
  const sandboxEmail = env.OUTREACH_SANDBOX_EMAIL?.trim().toLowerCase();
  const sandboxProfile = linkedinSlug(env.OUTREACH_SANDBOX_LINKEDIN);
  return {
    gmailConnector: env.GMAIL_CONNECTOR?.trim() || undefined,
    // Mailbox domains a rep may send from. Empty means any mailbox the rep connected.
    senderDomains: listed(env.OUTREACH_SENDER_DOMAINS).map((domain) => domain.toLowerCase().replace(/^@/, '')),
    // Sending is off until it is switched on. Saving a draft in the rep's own Gmail does not depend on it.
    sendEmail: env.GMAIL_SEND_ENABLED === 'true',
    sendLinkedin: env.LINKEDIN_SEND_ENABLED === 'true',
    linkedin: linkedinPins(env.LINKEDIN_ACCOUNTS),
    // For trying the flow without writing to a prospect: every email goes to this address, and every
    // LinkedIn note to this profile, whoever the draft is for. The review says so. The profile is kept as
    // its public name.
    sandbox: { ...(isAddress(sandboxEmail) ? { email: sandboxEmail } : {}), ...(sandboxProfile ? { linkedin: sandboxProfile } : {}) },
  };
}
export type OutreachSettings = ReturnType<typeof outreachSettings>;

// ---------------------------------------------------------------- Vercel Connect
// The two calls made to Vercel Connect, in the shape of its SDK. Tests hand in a stand-in.
type Subject = ReturnType<typeof subjectOf>;
export type ConnectSdk = {
  getToken(connector: string, params: { subject: Subject; scopes: string[] }, options?: { forceRefresh?: boolean }): Promise<string>;
  startAuthorization(connector: string, params: { subject: Subject; scopes: string[] }, options?: { deviceCode?: boolean; prompt?: string }): Promise<{ url: string }>;
};
export type AccountDeps = { env?: NodeJS.ProcessEnv; http?: Http; connect?: ConnectSdk };
// Loaded on first use, so a server that never sends never loads it.
export const connectSdk = async (deps: AccountDeps): Promise<ConnectSdk> => deps.connect ?? ((await import('@vercel/connect')) as unknown as ConnectSdk);
const said = (error: unknown) => String((error as Error)?.message ?? error).replace(/\s+/g, ' ').slice(0, 200);
// Connect's answers for a person who has not signed in, or whose grant is gone.
export const needsSignIn = (error: unknown) => {
  const { name, code } = (error ?? {}) as { name?: string; code?: string };
  return name === 'NoValidTokenError' || name === 'UserAuthorizationRequiredError' || code === 'no_token' || code === 'user_authorization_required';
};

// ---------------------------------------------------------------- Gmail
//   not_configured  this server has no Gmail connector
//   not_connected   the rep has not signed in, or Google no longer accepts the grant
//   not_allowed     the rep signed in to a mailbox this server does not send from. `address` is that mailbox
//   error           Connect or Gmail could not be asked just now
export type Mailbox = { ok: true; address: string; client: GmailClient } | { ok: false; reason: 'not_configured' | 'not_connected' | 'not_allowed' | 'error'; address?: string; detail?: string };
// The rep's own mailbox. `fresh` asks Connect again instead of taking a token this server already holds,
// so a grant the rep has withdrawn is not sent from: it is asked for before every write.
export async function mailboxOf(actor: Actor, options: { fresh?: boolean } = {}, deps: AccountDeps = {}): Promise<Mailbox> {
  const settings = outreachSettings(deps.env);
  if (!settings.gmailConnector) return { ok: false, reason: 'not_configured' };
  let token: string;
  try {
    token = await (await connectSdk(deps)).getToken(settings.gmailConnector, { subject: subjectOf(actor), scopes: [...GMAIL_SCOPES] }, { forceRefresh: Boolean(options.fresh) });
  } catch (error) {
    return needsSignIn(error) ? { ok: false, reason: 'not_connected' } : { ok: false, reason: 'error', detail: said(error) };
  }
  const client = gmailClient(token, deps.http);
  let address: string;
  try {
    address = await client.address();
  } catch (error) {
    const status = (error as { status?: number })?.status;
    return status === 401 || status === 403 ? { ok: false, reason: 'not_connected' } : { ok: false, reason: 'error', detail: said(error).replaceAll(token, '[redacted]') };
  }
  if (settings.senderDomains.length && !settings.senderDomains.includes(address.slice(address.lastIndexOf('@') + 1))) return { ok: false, reason: 'not_allowed', address };
  return { ok: true, address, client };
}
// A private sign-in link for that rep and nobody else: the grant it ends in is kept under their Slack
// user. Google asks which account each time, so a rep signed in to several chooses the one they send from.
export async function gmailSignIn(actor: Actor, deps: AccountDeps = {}): Promise<{ ok: true; url: string } | { ok: false; reason: 'not_configured' | 'error'; detail?: string }> {
  const settings = outreachSettings(deps.env);
  if (!settings.gmailConnector) return { ok: false, reason: 'not_configured' };
  try {
    const started = await (await connectSdk(deps)).startAuthorization(settings.gmailConnector, { subject: subjectOf(actor), scopes: [...GMAIL_SCOPES] }, { deviceCode: true, prompt: 'select_account' });
    return /^https:\/\//.test(started?.url ?? '') ? { ok: true, url: started.url } : { ok: false, reason: 'error', detail: 'No sign-in link came back.' };
  } catch (error) {
    return { ok: false, reason: 'error', detail: said(error) };
  }
}

// ---------------------------------------------------------------- LinkedIn
//   not_configured  this server has no UniPile key
//   not_connected   no UniPile account is pinned to this rep
//   error           UniPile could not be asked, the pinned account is not a working LinkedIn account, or
//                   it is not the member's the pin says it is
// `name` is the name LinkedIn shows for the member the account belongs to, as UniPile reads it now.
export type Seat = { ok: true; accountId: string; name: string; client: Pick<UnipileClient, 'member' | 'conversation' | 'invite' | 'message' | 'post' | 'comment'> } | { ok: false; reason: 'not_configured' | 'not_connected' | 'error'; detail?: string };
export async function linkedinSeat(actor: Actor, deps: AccountDeps = {}): Promise<Seat> {
  const config = unipileConfig(deps.env);
  if (!config) return { ok: false, reason: 'not_configured' };
  const pin = outreachSettings(deps.env).linkedin.get(actor.userId.toUpperCase());
  if (!pin) return { ok: false, reason: 'not_connected' };
  const client = unipileClient(config, deps.http);
  try {
    await client.account(pin.accountId);
    const owner = await client.owner(pin.accountId);
    // Whose account the pin says it is, held against whose it is. Never shown from the setting.
    if (pin.expected && !sameName(owner.slug, pin.expected) && !sameName(owner.name, pin.expected)) return { ok: false, reason: 'error', detail: 'The LinkedIn account pinned to you belongs to another member than the pin says.' };
    return { ok: true, accountId: pin.accountId, name: owner.name, client };
  } catch (error) {
    return { ok: false, reason: 'error', detail: said(error).replaceAll(config.key, '[redacted]') };
  }
}
