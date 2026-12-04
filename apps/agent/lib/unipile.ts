// LinkedIn through UniPile's v2 API, for one rep's own connected LinkedIn account: which account it is,
// how it stands to a person (connected, invited, neither), what the two have written to each other, and
// the writes a rep can approve from Slack: an invitation to connect, with a note or without one, a
// message to someone they are connected with, and a comment or a reply under a post.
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
//   POST {account}/users/me/relation-requests        { user_id, message? } -> 201 RelationRequest: id, type
//   GET  {account}/users/{user}/chat                 ChatLookup: data[] of { chat_id, has_history }
//   GET  {account}/chats/{chat}/messages             data[] of Message: text, timestamp, is_sender, ...
//   POST {account}/chats/{chat}/messages/send        { text } -> MessageSent: message_id
//   POST {account}/chats/send                        { text, users_ids } -> ChatStarted: chat_id, message_id
//   GET  {account}/posts/{post}                      Post: id, text, share_url, author, permissions
//   GET  {account}/posts/{post}/comments             data[] of Comment: id, ...
//   POST {account}/posts/{post}/comments             { text } -> 201 Comment: id
//   POST {account}/posts/{post}/comments/{comment}   { text } -> 201 Comment: id
//
// UniPile takes a native LinkedIn name on a read and only its own id on a write. So a member is looked up
// by the public name in their profile address and a post by its activity number, and every write goes to
// the `id` that read returned: for a member only when the read's `public_identifier` is the name that was
// asked for. The SDK's types do not say that a member read takes a public name. If it does not, the read
// fails and nothing is written. The post read by activity number is how the Adapt GTM agent's working
// comment publisher does it, and so is finding the comment a reply goes under.
//
// A write answers as a Gmail write does (lib/gmail.ts): `refused` when nothing was written, because the
// member or the post could not be confirmed, LinkedIn's own state rules it out, or UniPile said no; and
// `unknown` for anything else that is not a confirmed success. An unknown is never tried again. The two
// reads of an account and its owner have answered on the hosted deployment. The other reads and the writes
// have not been run against UniPile: test/outreach-providers.test.mjs holds their requests against a
// stand-in.
import type { Http, Written } from './gmail.ts';

const API = 'https://api.unipile.com/v2/';
export type UnipileConfig = { key: string };
export function unipileConfig(env: NodeJS.ProcessEnv = process.env): UnipileConfig | null {
  const key = env.UNIPILE_API_KEY?.trim();
  return key ? { key } : null;
}
// A v2 account id, as UniPile gives it.
export const isAccountId = (value: unknown): value is string => typeof value === 'string' && /^acc_[A-Za-z0-9]{4,80}$/.test(value);

// ---------------------------------------------------------------- Addresses
const linkedinPage = (url: unknown) => {
  if (typeof url !== 'string') return null;
  try {
    const link = new URL(url.trim());
    return (link.protocol === 'https:' || link.protocol === 'http:') && !link.username && !link.password && !link.port && /^(?:[a-z]{2,3}\.)?linkedin\.com$/i.test(link.hostname) ? link : null;
  } catch {
    return null;
  }
};
// The public name of a LinkedIn profile, from its address: https://www.linkedin.com/in/<name>. Any other
// page on LinkedIn, and any other site, names nobody.
export function linkedinSlug(url: unknown): string | null {
  const slug = /^\/in\/([^/]+)\/?$/.exec(linkedinPage(url)?.pathname ?? '')?.[1];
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

// The post a LinkedIn address is of, by its activity number, and the comment on it when the address is of
// one. An address that does not say which post, or names a comment of another post, or a reply inside a
// comment's own replies, is of nothing: a comment is never posted somewhere the address did not name.
export type PostTarget = { activity: string; comment?: string };
export function linkedinPost(url: unknown): PostTarget | null {
  const link = linkedinPage(url);
  if (!link) return null;
  const activity = /^\/feed\/update\/urn:li:activity:(\d{10,22})\/?$/.exec(link.pathname)?.[1] ?? /^\/posts\/(?:[^/]*-)?activity-(\d{10,22})(?:-[\w-]+)?\/?$/.exec(link.pathname)?.[1];
  if (!activity) return null;
  const named = link.searchParams.get('commentUrn');
  const comment = named === null ? null : /^urn:li:comment:\((?:activity|ugcPost|share):(\d+),(\d+)\)$/.exec(named);
  if (named !== null && (!comment || comment[1] !== activity)) return null;
  if ((!comment && link.searchParams.has('dashCommentUrn')) || link.searchParams.has('replyUrn')) return null;
  return comment ? { activity, comment: comment[2] } : { activity };
}
export const postUrl = (target: PostTarget) => `https://www.linkedin.com/feed/update/urn:li:activity:${target.activity}/` + (target.comment ? `?commentUrn=${encodeURIComponent(`urn:li:comment:(activity:${target.activity},${target.comment})`)}` : '');

// ---------------------------------------------------------------- The client
export type UnipileClient = ReturnType<typeof unipileClient>;
// How the rep's account stands to a member: `pending` is an invitation from the account that the member
// has not answered, and `unknown` is a member LinkedIn gave no distance for.
export type Relation = 'connected' | 'pending' | 'not_connected' | 'self' | 'unknown';
// The member a profile address names, as the rep's account sees them.
export type Member = { providerId: string; name: string; relation: Relation };
// What the rep's account and a member have written to each other, the latest last. `unclear` is more than
// one conversation with none that plainly holds the history.
export type Conversation = { state: 'none' | 'unclear' | 'found'; messages: { mine: boolean; at: string; text: string }[] };
export type Post = { id: string; url: string; excerpt: string; author: { name: string; slug: string }; canComment: boolean };

// Answers that say the write was not taken.
const DECLINED = new Set([400, 401, 403, 404, 405, 409, 413, 415, 422, 429]);
const record = (value: unknown) => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null);
const text = (value: unknown, max = 200) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
// An id UniPile gave back, as it reads: something, and not unbounded. It is always encoded into a path.
const anyId = (value: unknown) => (typeof value === 'string' && value.length > 0 && value.length < 1200 ? value : '');
const part = (value: string) => encodeURIComponent(value);
// Two names for one person or profile, whatever their case and spacing.
export const sameName = (a: string, b: string) => a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase();
const refused = (detail: string): Written => ({ ok: false, outcome: 'refused', detail });
const reasonOf = (error: unknown, otherwise: string) => text((error as Error)?.message, 200) || otherwise;
// Whether a comment UniPile lists is the one a LinkedIn address names. UniPile encodes the native id for
// some clients, so both readings of it are held against the exact forms LinkedIn writes: never against
// an author's name or the wording, which can repeat within one post.
function isComment(providerId: unknown, activity: string, comment: string) {
  const id = anyId(providerId);
  if (!id) return false;
  const readings = [id];
  if (/^[\w+/=-]+$/.test(id)) readings.push(Buffer.from(id, 'base64url').toString('utf8'));
  return readings.some((reading) => reading === comment || reading === 'comment:' + comment || reading === `urn:li:comment:(activity:${activity},${comment})` || reading === `urn:li:fsd_comment:(${comment},urn:li:activity:${activity})`);
}

export function unipileClient(config: UnipileConfig, http: Http = fetch) {
  const headers = { 'X-API-KEY': config.key, accept: 'application/json' };
  const account = (accountId: string) => {
    if (!isAccountId(accountId)) throw new Error('Not a UniPile account id.');
    return accountId;
  };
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
  const messageId = (value: unknown) => anyId(Array.isArray(value) ? value[0] : value);

  // The member a profile's public name stands for, as the account sees them. An answer that is not a
  // profile, or is another profile, identifies nobody.
  async function member(accountId: string, slug: string): Promise<Member> {
    const found = await read(`${account(accountId)}/users/${part(slug)}`);
    const providerId = anyId(found.id);
    if (found.object !== 'UserProfile' || !providerId) throw new Error('UniPile did not identify that LinkedIn member.');
    if (!sameName(text(found.public_identifier, 300), slug)) throw new Error('UniPile did not confirm that the member it found is the one at that profile address.');
    const specifics = record(found.specifics);
    const distance = text(specifics?.network_distance);
    const relation: Relation =
      distance === 'SELF' ? 'self' : distance === 'FIRST_DEGREE' ? 'connected' : text(specifics?.relation_request_status) === 'PENDING' ? 'pending' : ['SECOND_DEGREE', 'THIRD_DEGREE', 'OUT_OF_NETWORK'].includes(distance) ? 'not_connected' : 'unknown';
    return { providerId, name: text(found.display_name, 120) || [text(found.first_name, 60), text(found.last_name, 60)].filter(Boolean).join(' '), relation };
  }
  // The conversations the account has with a member, and the one a message would land in: the only one,
  // or the one of several that holds the history. Empty when it is not clear which.
  async function chatsWith(accountId: string, providerId: string) {
    const lookup = await read(`${account(accountId)}/users/${part(providerId)}/chat`);
    if (lookup.object !== 'ChatLookup' || !Array.isArray(lookup.data)) throw new Error('UniPile did not say whether a conversation exists.');
    const chats = lookup.data as { chat_id?: unknown; has_history?: unknown }[];
    const withHistory = chats.filter((chat) => chat?.has_history === true);
    return { count: chats.length, chatId: anyId((chats.length === 1 ? chats[0] : withHistory.length === 1 ? withHistory[0] : undefined)?.chat_id) };
  }
  // The post an address names, as the account sees it.
  async function post(accountId: string, target: PostTarget): Promise<Post> {
    const found = await read(`${account(accountId)}/posts/${part('activity:' + target.activity)}`);
    const id = anyId(found.id);
    if (found.object !== 'Post' || !id) throw new Error('UniPile did not find that LinkedIn post.');
    const author = record(found.author);
    return {
      id,
      url: /^https:\/\//.test(text(found.share_url, 600)) ? text(found.share_url, 600) : postUrl({ activity: target.activity }),
      excerpt: text(found.text, 280),
      author: { name: text(author?.display_name, 120), slug: text(author?.public_identifier, 300) },
      canComment: found.can_comment !== false && record(found.permissions)?.can_post_comments !== false,
    };
  }
  // UniPile's id for the comment an address names, among the post's comments, a page at a time. Empty
  // when it is not there, or cannot be replied to.
  async function commentOn(comments: string, target: Required<PostTarget>) {
    for (let offset = 0; offset < 500; offset += 50) {
      const page = await read(`${comments}?offset=${offset}&limit=50`);
      const rows = (Array.isArray(page.data) ? page.data : Array.isArray(page.items) ? page.items : null) as { id?: unknown; can_reply?: unknown }[] | null;
      if (!rows) break;
      const found = rows.find((row) => isComment(row?.id, target.activity, target.comment));
      if (found) return found.can_reply === false ? '' : anyId(found.id);
      if (rows.length < 50) break;
    }
    return '';
  }

  return {
    // The connected account under an id: it has to be that account, a LinkedIn one, working and not
    // locked. `owner` is LinkedIn's own id for the member the account belongs to.
    async account(accountId: string) {
      const found = await read('accounts/' + account(accountId));
      if (found.object !== 'Account' || found.id !== accountId) throw new Error('UniPile answered for another account.');
      if (text(found.provider).toLowerCase() !== 'linkedin') throw new Error('That UniPile account is not a LinkedIn account.');
      if (found.is_locked === true || !['running', 'degraded', 'partial'].includes(text(found.status))) throw new Error('That LinkedIn account is not working in UniPile and has to be signed in again there.');
      return { id: accountId, name: text(found.name, 120), owner: text(found.user_id, 300) };
    },
    // The member the account itself belongs to, by the name and public name LinkedIn shows for them.
    async owner(accountId: string) {
      const found = await read(`${account(accountId)}/users/me`);
      const name = text(found.display_name, 120) || [text(found.first_name, 60), text(found.last_name, 60)].filter(Boolean).join(' ');
      if (found.object !== 'UserProfile' || !name) throw new Error('UniPile did not say whose LinkedIn account that is.');
      return { name, slug: text(found.public_identifier, 300), providerId: anyId(found.id) };
    },
    // Who a profile address names and how the account stands to them. LinkedIn may count this as the
    // account looking at the profile, so it is asked only for a rep who asked about that person.
    member,
    // What the account and the member at a profile address have written to each other: the last few
    // messages, the latest last. These are the rep's own messages, and are shown to nobody else.
    async conversation(accountId: string, slug: string, limit = 6): Promise<Conversation & { member: Member }> {
      const who = await member(accountId, slug);
      const chats = await chatsWith(accountId, who.providerId);
      if (!chats.count) return { member: who, state: 'none', messages: [] };
      if (!chats.chatId) return { member: who, state: 'unclear', messages: [] };
      const listed = await read(`${accountId}/chats/${part(chats.chatId)}/messages?limit=20`);
      const rows = (Array.isArray(listed.data) ? listed.data : []) as Record<string, unknown>[];
      const messages = rows
        .filter((row) => row?.object === 'Message' && row.is_event !== true && row.is_deleted !== true && row.is_hidden !== true && text(row.text, 2000))
        .map((row) => ({ mine: row.is_sender === true, at: text(row.timestamp, 40), text: text(row.text, 600) }))
        .sort((a, b) => a.at.localeCompare(b.at))
        .slice(-limit);
      return { member: who, state: 'found', messages };
    },
    // An invitation to connect, to the member at a profile address: with the note, or with none when no
    // note is given, and then the request carries no message at all. Someone already connected, or
    // already holding an invitation from this account, is not invited again.
    async invite(accountId: string, slug: string, message?: string): Promise<Written> {
      let who: Member;
      try {
        who = await member(accountId, slug);
      } catch (error) {
        return refused(reasonOf(error, 'The member could not be confirmed.'));
      }
      if (who.relation === 'self') return refused('That profile is the account’s own.');
      if (who.relation === 'connected') return refused('You are already connected with them on LinkedIn.');
      if (who.relation === 'pending') return refused('An invitation to them is already pending on LinkedIn.');
      const note = message?.trim();
      return write(`${accountId}/users/me/relation-requests`, note ? { user_id: who.providerId, message: note } : { user_id: who.providerId }, (created) => (created.object === 'RelationRequest' && created.type !== 'received' ? anyId(created.id) : ''));
    },
    // A message to the member at a profile address, whom the account is connected with: in the
    // conversation the two already have, or as the first message of a new one. Nobody else is written to:
    // no InMail is sent.
    async message(accountId: string, slug: string, body: string): Promise<Written> {
      let who: Member;
      let chats: Awaited<ReturnType<typeof chatsWith>>;
      try {
        who = await member(accountId, slug);
        if (who.relation === 'self') return refused('That profile is the account’s own.');
        if (who.relation === 'not_connected' || who.relation === 'pending') return refused('You are not connected with them on LinkedIn, so a message cannot be sent.');
        chats = await chatsWith(accountId, who.providerId);
      } catch (error) {
        return refused(reasonOf(error, 'The member could not be confirmed.'));
      }
      // A chat that was started with no message id sent no message, so it confirms nothing.
      if (!chats.count) return write(`${accountId}/chats/send`, { text: body, users_ids: who.providerId }, (created) => (created.object === 'ChatStarted' ? messageId(created.message_id) : ''));
      if (!chats.chatId) return refused('LinkedIn holds more than one conversation with them, so it is not clear where this would go. Send it from LinkedIn.');
      return write(`${accountId}/chats/${part(chats.chatId)}/messages/send`, { text: body }, (created) => (created.object === 'MessageSent' ? messageId(created.message_id) || 'sent' : ''));
    },
    // The post a LinkedIn address names, as the account sees it: whose it is and how it opens.
    post,
    // A comment under the post an address names, or a reply under the comment it names. The post is read
    // again first: it has to be there, be open to this account's comments, and be by `author` when one is
    // given, as the public name in their profile address. A reply goes under exactly the comment named,
    // or nowhere.
    async comment(accountId: string, target: PostTarget, body: string, author?: string): Promise<Written> {
      let path: string;
      try {
        const found = await post(accountId, target);
        if (author && !sameName(found.author.slug, author)) return refused('That post is not by the person this was written for.');
        if (!found.canComment) return refused('LinkedIn does not let this account comment on that post.');
        path = `${accountId}/posts/${part(found.id)}/comments`;
        if (target.comment) {
          const parent = await commentOn(path, { activity: target.activity, comment: target.comment });
          if (!parent) return refused('The comment to reply under could not be found on that post, or takes no replies.');
          path += '/' + part(parent);
        }
      } catch (error) {
        return refused(reasonOf(error, 'The post could not be confirmed.'));
      }
      return write(path, { text: body }, (created) => (created.object === 'Comment' && created.is_sender !== false ? anyId(created.id) : ''));
    },
  };
}
