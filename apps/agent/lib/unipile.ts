// LinkedIn through UniPile's v2 API, for one rep's own connected LinkedIn account: which account it is,
// who a profile address names, and the two writes a rep can approve from Slack, a connection invite with
// a note and a message to someone they are connected with.
//
// Every request goes to https://api.unipile.com/v2/ with this server's own service key (UNIPILE_API_KEY).
// An account is named by the caller, which takes it from the operator's pin for that Slack user
// (lib/outreach-accounts.ts) and never from a model or a message.
//
// The routes and the fields read from them are UniPile's own, as its SDK (@unipile/sdk 2.77.0) types them:
//
//   GET  accounts/{account}                          Account: id, provider, status, is_locked, name, user_id
//   GET  {account}/users/{user}                      UserProfile: id, public_identifier, display_name, and
//                                                    for LinkedIn specifics.network_distance and
//                                                    specifics.relation_request_status. `me` is the owner
//   POST {account}/users/me/relation-requests        { user_id, message } -> 201 RelationRequest: id, type
//   GET  {account}/users/{user}/chat                 ChatLookup: data[] of { chat_id, has_history }
//   POST {account}/chats/{chat}/messages/send        { text } -> MessageSent: message_id
//   POST {account}/chats/send                        { text, users_ids } -> ChatStarted: chat_id, message_id
//
// A member is looked up by the public name in their profile address, which UniPile takes on a read. A
// write takes only the provider's own id for the member, so every write goes to the `id` that lookup
// returned, and only when the lookup's `public_identifier` is the name that was asked for. The SDK's types
// do not say that a read takes a public name. If it does not, the lookup fails and nothing is written.
//
// A write answers as a Gmail write does (lib/gmail.ts): `refused` when nothing was written, because the
// member could not be confirmed, LinkedIn's own state rules it out, or UniPile said no; and `unknown` for
// anything else that is not a confirmed success. An unknown is never tried again. Nothing here was run
// against UniPile from this repository: test/unipile.test.mjs holds the requests against a stand-in.
import type { Http, Written } from './gmail.ts';

const API = 'https://api.unipile.com/v2/';
export type UnipileConfig = { key: string };
export function unipileConfig(env: NodeJS.ProcessEnv = process.env): UnipileConfig | null {
  const key = env.UNIPILE_API_KEY?.trim();
  return key ? { key } : null;
}
// A v2 account id, as UniPile gives it.
export const isAccountId = (value: unknown): value is string => typeof value === 'string' && /^acc_[A-Za-z0-9]{4,80}$/.test(value);

// The public name of a LinkedIn profile, from its address: https://www.linkedin.com/in/<name>. Any other
// page on LinkedIn, and any other site, names nobody.
export function linkedinSlug(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  let link: URL;
  try {
    link = new URL(url.trim());
  } catch {
    return null;
  }
  if (link.protocol !== 'https:' && link.protocol !== 'http:') return null;
  if (link.username || link.password || !/^(?:[a-z]{2,3}\.)?linkedin\.com$/i.test(link.hostname)) return null;
  const slug = /^\/in\/([^/]+)\/?$/.exec(link.pathname)?.[1];
  if (!slug) return null;
  try {
    const name = decodeURIComponent(slug);
    // `me` is UniPile's word for the account's own owner, and is never a profile to write to.
    return /^[\p{L}\p{N}_-]{2,200}$/u.test(name) && name.toLowerCase() !== 'me' ? name : null;
  } catch {
    return null;
  }
}
export const profileUrl = (slug: string) => 'https://www.linkedin.com/in/' + encodeURIComponent(slug);

export type UnipileClient = ReturnType<typeof unipileClient>;
// The member a profile address names, as the rep's account sees them.
export type Member = { providerId: string; distance?: string; request?: string };
// Answers that say the write was not taken.
const DECLINED = new Set([400, 401, 403, 404, 405, 409, 413, 415, 422, 429]);
const record = (value: unknown) => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null);
const text = (value: unknown, max = 200) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
// An id a write can be addressed to: present, and nothing that could change the path it is put in.
const safeId = (value: unknown) => (typeof value === 'string' && value.length > 0 && value.length < 1200 && !/[\s/?#]/.test(value) ? value : '');
const part = (value: string) => encodeURIComponent(value);
// Two names for one person or profile, whatever their case and spacing.
export const sameName = (a: string, b: string) => a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase();
const refused = (detail: string): Written => ({ ok: false, outcome: 'refused', detail });

export function unipileClient(config: UnipileConfig, http: Http = fetch) {
  const headers = { 'X-API-KEY': config.key, accept: 'application/json' };
  // UniPile's own reason, bounded, and never the key.
  const reason = async (response: Response) => {
    const body = record(await response.json().catch(() => null));
    return text(body?.detail ?? body?.title ?? body?.message ?? body?.type ?? response.statusText).replaceAll(config.key, '[redacted]');
  };
  async function read(path: string) {
    const response = await http(API + path, { headers, redirect: 'error', signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw Object.assign(new Error(`UniPile ${response.status}: ${await reason(response)}`), { status: response.status });
    const body = record(await response.json().catch(() => null));
    if (!body) throw new Error('UniPile answered without a record.');
    return body;
  }
  // One request, and never a second. `sent` reads the id of what was written out of a success, and an
  // answer it reads none from is left unknown.
  async function write(path: string, body: Record<string, unknown>, sent: (created: Record<string, unknown>) => string): Promise<Written> {
    let response: Response;
    try {
      response = await http(API + path, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(15_000) });
    } catch {
      return { ok: false, outcome: 'unknown', detail: 'UniPile did not answer.' };
    }
    if (DECLINED.has(response.status)) return refused((await reason(response)) || 'UniPile answered ' + response.status + '.');
    if (!response.ok) return { ok: false, outcome: 'unknown', detail: 'UniPile answered ' + response.status + '.' };
    const created = record(await response.json().catch(() => null));
    const id = created ? sent(created) : '';
    return id ? { ok: true, id: id.slice(0, 200) } : { ok: false, outcome: 'unknown', detail: 'UniPile answered without confirming it.' };
  }
  // The id of a message a send returned: a string, or the first of several.
  const messageId = (value: unknown) => safeId(Array.isArray(value) ? value[0] : value);

  // The member a profile's public name stands for, as the account sees them. An answer that is not a
  // profile, or is another profile, identifies nobody.
  async function member(accountId: string, slug: string): Promise<Member> {
    if (!isAccountId(accountId)) throw new Error('Not a UniPile account id.');
    const found = await read(`${accountId}/users/${part(slug)}`);
    const providerId = safeId(found.id);
    if (found.object !== 'UserProfile' || !providerId) throw new Error('UniPile did not identify that LinkedIn member.');
    if (!sameName(text(found.public_identifier, 300), slug)) throw new Error('UniPile did not confirm that the member it found is the one at that profile address.');
    const specifics = record(found.specifics);
    return { providerId, ...(text(specifics?.network_distance) ? { distance: text(specifics?.network_distance) } : {}), ...(text(specifics?.relation_request_status) ? { request: text(specifics?.relation_request_status) } : {}) };
  }

  return {
    // The connected account under an id: it has to be that account, a LinkedIn one, working and not
    // locked. `owner` is LinkedIn's own id for the member the account belongs to.
    async account(accountId: string) {
      if (!isAccountId(accountId)) throw new Error('Not a UniPile account id.');
      const found = await read('accounts/' + accountId);
      if (found.object !== 'Account' || found.id !== accountId) throw new Error('UniPile answered for another account.');
      if (text(found.provider).toLowerCase() !== 'linkedin') throw new Error('That UniPile account is not a LinkedIn account.');
      if (found.is_locked === true || !['running', 'degraded', 'partial'].includes(text(found.status))) throw new Error('That LinkedIn account is not working in UniPile and has to be signed in again there.');
      return { id: accountId, name: text(found.name, 120), owner: text(found.user_id, 300) };
    },
    // The member the account itself belongs to, by the name and public name LinkedIn shows for them.
    async owner(accountId: string) {
      if (!isAccountId(accountId)) throw new Error('Not a UniPile account id.');
      const found = await read(`${accountId}/users/me`);
      const name = text(found.display_name, 120) || [text(found.first_name, 60), text(found.last_name, 60)].filter(Boolean).join(' ');
      if (found.object !== 'UserProfile' || !name) throw new Error('UniPile did not say whose LinkedIn account that is.');
      return { name, slug: text(found.public_identifier, 300), providerId: safeId(found.id) };
    },
    // LinkedIn may count this as the account looking at the profile, so it is asked only once a rep has
    // pressed a button.
    member,
    // An invitation to connect, with the note, to the member at a profile address. Someone already
    // connected, or already holding an invite from this account, is not invited again.
    async invite(accountId: string, slug: string, message: string): Promise<Written> {
      let who: Member;
      try {
        who = await member(accountId, slug);
      } catch (error) {
        return refused(text((error as Error)?.message, 200) || 'The member could not be confirmed.');
      }
      if (who.distance === 'SELF') return refused('That profile is the account’s own.');
      if (who.distance === 'FIRST_DEGREE') return refused('You are already connected with them on LinkedIn. It can go as a message instead.');
      if (who.request === 'PENDING') return refused('An invite to them is already pending on LinkedIn.');
      return write(`${accountId}/users/me/relation-requests`, { user_id: who.providerId, message }, (created) => (created.object === 'RelationRequest' && created.type !== 'received' ? safeId(created.id) : ''));
    },
    // A message to the member at a profile address, whom the account is connected with: in the
    // conversation the two already have, or as the first message of a new one. Nobody else is written to:
    // no InMail is sent.
    async message(accountId: string, slug: string, body: string): Promise<Written> {
      let who: Member;
      let chats: { chat_id?: unknown; has_history?: unknown }[];
      try {
        who = await member(accountId, slug);
        if (who.distance === 'SELF') return refused('That profile is the account’s own.');
        if (who.distance && who.distance !== 'FIRST_DEGREE') return refused('You are not connected with them on LinkedIn, so a message cannot be sent. It can go as an invite instead.');
        const lookup = await read(`${accountId}/users/${part(who.providerId)}/chat`);
        if (lookup.object !== 'ChatLookup' || !Array.isArray(lookup.data)) throw new Error('UniPile did not say whether a conversation exists.');
        chats = lookup.data;
      } catch (error) {
        return refused(text((error as Error)?.message, 200) || 'The member could not be confirmed.');
      }
      // A chat that was started with no message id sent no message, so it confirms nothing.
      if (!chats.length) return write(`${accountId}/chats/send`, { text: body, users_ids: who.providerId }, (created) => (created.object === 'ChatStarted' ? messageId(created.message_id) : ''));
      // One conversation, or the one of several that holds the history. Otherwise it is not clear where
      // the message would land, and it is not sent.
      const withHistory = chats.filter((chat) => chat?.has_history === true);
      const chatId = safeId((chats.length === 1 ? chats[0] : withHistory.length === 1 ? withHistory[0] : undefined)?.chat_id);
      if (!chatId) return refused('LinkedIn holds more than one conversation with them, so it is not clear where this would go. Send it from LinkedIn.');
      return write(`${accountId}/chats/${part(chatId)}/messages/send`, { text: body }, (created) => (created.object === 'MessageSent' ? messageId(created.message_id) || 'sent' : ''));
    },
  };
}
