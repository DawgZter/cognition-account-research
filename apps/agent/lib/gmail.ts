// Gmail, for one rep's own mailbox: who the mailbox is, the thread it already has with a person, and the
// two writes a rep can approve from Slack, a saved draft and a sent message.
//
// It is handed a token for one mailbox and reaches fixed Gmail routes under users/me with it. Nothing
// here chooses a mailbox, a recipient or a text: lib/outreach-delivery.ts decides those from the saved
// draft and the rep's click, and calls a write at most once for a click.
//
// A write answers with what is known and no more:
//   ok        Gmail returned the id of the draft or the message
//   refused   Gmail said no before taking it, so nothing was written
//   signin    Gmail did not accept the token, so nothing was written
//   unknown   no answer, a server error or an answer without an id. It may have been written, so the
//             caller never tries again
import { createHash } from 'node:crypto';

export type Http = typeof fetch;
const API = 'https://gmail.googleapis.com/gmail/v1/users/me/';
// Reading the mailbox's address, threads and signature, and writing drafts and sent mail. Nothing wider.
export const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.compose'];

const ADDRESS = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,}$/;
// A bare address, with no display name and nothing that could start another header.
export const isAddress = (value: unknown): value is string => typeof value === 'string' && value.length <= 254 && ADDRESS.test(value);
const SAFE_ID = /^[A-Za-z0-9_-]{1,200}$/;
const MESSAGE_ID = /^<[^<>\s]{3,900}>$/;

// ---------------------------------------------------------------- The message
// `signature` is the mailbox's own saved Gmail signature, as HTML. `reply` threads the message under one
// that is already in the mailbox.
export type Mail = { from: string; to: string; subject: string; text: string; signature?: string; reply?: { messageId: string; references?: string } };

const escapeHtml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
// A signature that can be sent as it is saved. One that embeds an attachment cannot be rebuilt here, so
// the message goes without it and the review says nothing about a signature.
export const usableSignature = (html: unknown) => {
  const saved = typeof html === 'string' ? html.trim() : '';
  return saved && !/\bcid:/i.test(saved) ? saved : '';
};
// The signature as plain text, for the plain alternative of the message. Tags are dropped, a line ends
// where a block does, and `&amp;` is read last so text that spells out an entity stays as written.
export function plainOf(html: string) {
  return html
    .replace(/<(script|style|head)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:div|p|tr|li|h[1-6])\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}
// The two alternatives of one message: the reviewed text, and the signature under it when there is one.
export function bodies(text: string, signature = '') {
  const copy = text.replace(/\r\n?/g, '\n').trimEnd();
  const saved = usableSignature(signature);
  const plain = saved ? plainOf(saved) : '';
  return {
    text: plain ? `${copy}\n\n${plain}` : copy,
    html: `<div dir="ltr">${escapeHtml(copy).replace(/\n/g, '<br>')}</div>` + (saved ? `<br><div class="gmail_signature" data-smartmail="gmail_signature">${saved}</div>` : ''),
  };
}

const oneLine = (value: string, what: string) => {
  if (/[\r\n\0]/.test(value)) throw new Error(`The ${what} holds a line break.`);
  return value;
};
const base64Lines = (value: string) => Buffer.from(value, 'utf8').toString('base64').match(/.{1,76}/g)?.join('\r\n') ?? '';
// A subject outside plain ASCII is sent as UTF-8 encoded words, none longer than a header line allows and
// none splitting a character.
function encodedSubject(value: string) {
  if (/^[\x20-\x7e]*$/.test(value)) return value;
  const chunks: string[] = [];
  let chunk = '';
  for (const character of value) {
    if (Buffer.byteLength(chunk + character) > 42) {
      chunks.push(chunk);
      chunk = '';
    }
    chunk += character;
  }
  chunks.push(chunk);
  return chunks.map((part) => `=?UTF-8?B?${Buffer.from(part).toString('base64')}?=`).join('\r\n ');
}
const messageIds = (value: string | undefined) => (value ?? '').split(/\s+/).filter((id) => MESSAGE_ID.test(id));

// The message as Gmail takes it. It throws on anything that is not one sender, one recipient and one
// subject line, before a request is made.
export function mimeOf(mail: Mail) {
  if (!isAddress(mail.from) || !isAddress(mail.to)) throw new Error('A message goes from one plain email address to one plain email address.');
  const subject = oneLine(mail.subject, 'subject').trim();
  if (!subject) throw new Error('The message has no subject.');
  const { text, html } = bodies(mail.text, mail.signature);
  if (!text.trim()) throw new Error('The message has no text.');
  const boundary = 'outreach-' + createHash('sha256').update(JSON.stringify([mail.from, mail.to, subject, text, html])).digest('hex').slice(0, 32);
  const headers = [`From: ${mail.from}`, `To: ${mail.to}`, `Subject: ${encodedSubject(subject)}`, 'MIME-Version: 1.0'];
  if (mail.reply) {
    const [parent] = messageIds(mail.reply.messageId);
    if (!parent) throw new Error('The message to reply to has no Message-ID, so a reply cannot be threaded under it.');
    const references = [...new Set([...messageIds(mail.reply.references), parent])];
    headers.push(`In-Reply-To: ${parent}`, `References: ${references.join('\r\n ')}`);
  }
  headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
  const part = (type: string, value: string) => `Content-Type: ${type}; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${base64Lines(value)}`;
  return `${headers.join('\r\n')}\r\n\r\n--${boundary}\r\n${part('text/plain', text)}\r\n--${boundary}\r\n${part('text/html', html)}\r\n--${boundary}--\r\n`;
}

// ---------------------------------------------------------------- The mailbox
// The newest conversation the mailbox has with one address, and the message in it a reply goes under.
export type MailThread = { id: string; subject: string; messageId: string; references?: string; at?: string };
export type Written = { ok: true; id: string; threadId?: string } | { ok: false; outcome: 'refused' | 'signin' | 'unknown'; detail: string };
export type GmailClient = ReturnType<typeof gmailClient>;

// Answers that say Gmail did not take the write.
const REFUSED = new Set([400, 403, 404, 413, 429]);
type Header = { name?: string; value?: string };
type Message = { id?: string; threadId?: string; labelIds?: string[]; internalDate?: string; payload?: { headers?: Header[] } };

export function gmailClient(token: string, http: Http = fetch) {
  const authorization = 'Bearer ' + token;
  // Gmail's own reason, bounded, and never the token.
  const reason = async (response: Response) => {
    const body = (await response.json().catch(() => null)) as { error?: { message?: unknown } } | null;
    return String(body?.error?.message ?? response.statusText ?? '').replaceAll(token, '[redacted]').replace(/\s+/g, ' ').trim().slice(0, 200);
  };
  async function read(path: string, query: [string, string][] = []) {
    const url = new URL(API + path);
    for (const [name, value] of query) url.searchParams.append(name, value);
    const response = await http(url, { headers: { authorization }, redirect: 'error', signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw Object.assign(new Error(`Gmail ${response.status}${response.status === 401 ? '' : ': ' + (await reason(response))}`), { status: response.status });
    return (await response.json()) as Record<string, unknown>;
  }
  // One request, and never a second: an answer that does not say the write was taken is left as it is.
  async function write(path: 'drafts' | 'messages/send', body: unknown): Promise<Written> {
    let response: Response;
    try {
      response = await http(API + path, { method: 'POST', headers: { authorization, 'content-type': 'application/json' }, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(25_000) });
    } catch {
      return { ok: false, outcome: 'unknown', detail: 'Gmail did not answer.' };
    }
    if (response.status === 401) return { ok: false, outcome: 'signin', detail: 'Gmail did not accept the sign-in.' };
    if (REFUSED.has(response.status)) return { ok: false, outcome: 'refused', detail: (await reason(response)) || 'Gmail answered ' + response.status + '.' };
    if (!response.ok) return { ok: false, outcome: 'unknown', detail: 'Gmail answered ' + response.status + '.' };
    const saved = (await response.json().catch(() => null)) as { id?: unknown; threadId?: unknown; message?: { threadId?: unknown } } | null;
    const id = typeof saved?.id === 'string' ? saved.id : '';
    if (!id) return { ok: false, outcome: 'unknown', detail: 'Gmail answered without an id.' };
    const threadId = saved?.threadId ?? saved?.message?.threadId;
    return { ok: true, id, ...(typeof threadId === 'string' ? { threadId } : {}) };
  }
  const raw = (mime: string) => Buffer.from(mime, 'utf8').toString('base64url');
  const inThread = (threadId: string | undefined) => (threadId && SAFE_ID.test(threadId) ? { threadId } : {});

  return {
    // The address of the mailbox the token is for, in lower case.
    async address() {
      const address = String((await read('profile')).emailAddress ?? '').toLowerCase();
      if (!isAddress(address)) throw new Error('Gmail did not say which mailbox this is.');
      return address;
    },
    // The mailbox's saved signature for that address, or nothing when it has none that can be sent.
    async signature(address: string) {
      const settings = await read('settings/sendAs/' + encodeURIComponent(address), [['fields', 'sendAsEmail,signature']]);
      return String(settings.sendAsEmail ?? '').toLowerCase() === address.toLowerCase() ? usableSignature(settings.signature) : '';
    },
    // The newest conversation with an address that holds a message someone sent, and its last such
    // message. A conversation that is only an unsent draft is not one. Null when there is none, or when
    // its last message cannot be replied to by its id.
    async latestThread(address: string): Promise<MailThread | null> {
      if (!isAddress(address)) throw new Error('Not a plain email address.');
      const found = await read('threads', [['q', `(from:${address} OR to:${address} OR cc:${address}) -in:draft -in:chats`], ['maxResults', '1']]);
      const id = (found.threads as { id?: unknown }[] | undefined)?.[0]?.id;
      if (typeof id !== 'string' || !SAFE_ID.test(id)) return null;
      const thread = await read('threads/' + id, [['format', 'metadata'], ['metadataHeaders', 'Subject'], ['metadataHeaders', 'Message-ID'], ['metadataHeaders', 'References']]);
      const last = ((thread.messages as Message[] | undefined) ?? []).filter((message) => !message.labelIds?.includes('DRAFT')).at(-1);
      if (!last) return null;
      const header = (name: string) => (last.payload?.headers ?? []).find((entry) => entry.name?.toLowerCase() === name)?.value?.replace(/\s+/g, ' ').trim() ?? '';
      const [messageId] = messageIds(header('message-id'));
      if (!messageId) return null;
      const references = messageIds(header('references')).join(' ');
      const at = Number(last.internalDate);
      return {
        id,
        subject: (header('subject').replace(/^(?:\s*(?:re|fwd?|aw)\s*:\s*)+/i, '').trim() || '(no subject)').slice(0, 200),
        messageId,
        ...(references ? { references } : {}),
        ...(Number.isFinite(at) && at > 0 ? { at: new Date(at).toISOString() } : {}),
      };
    },
    // Saves the message as a draft in the mailbox. It sends nothing.
    saveDraft: (mime: string, threadId?: string) => write('drafts', { message: { raw: raw(mime), ...inThread(threadId) } }),
    // Sends the message from the mailbox.
    send: (mime: string, threadId?: string) => write('messages/send', { raw: raw(mime), ...inThread(threadId) }),
  };
}
