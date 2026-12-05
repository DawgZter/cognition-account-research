// An account in a Slack thread. A rep names a domain, a card for that account is posted in the thread,
// and the thread is the account's from then on: the card is the one message that shows the account, and
// it is rewritten in place as the saved record changes.
//
// Three things happen to a card, and each is an operation here:
//   openAccount      the rep named the account. Post what the record holds, or the offer to research it.
//   confirmResearch  the rep pressed Research or Refresh. Start the run the account page would start.
//   syncAccount      the record may have changed. Draw it again and update the message if it differs.
//
// A card is opened for a mention by the channel, and for a message that asked without one by the agent's
// own tool (lib/slack-ambient.ts). Both call openAccount, so a thread is bound to its account one way.
//
// A click starts research at most once. Slack can deliver one click twice, and the second delivery can
// arrive after the run it started has closed, when the account would otherwise admit a refresh. So the
// card remembers the clicks it has taken, by Slack's id for each, and a click on a message that is not
// the thread's card starts nothing.
//
// Slack is handed in as one function, so the channel passes its own signed client, the durable follower
// passes the bot token's, and a test passes a recorder. Nothing here knows which.
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { normalizeDomain } from './domain.ts';
import { startResearch, type ResearchDelivery } from './research-start.ts';
import { accountMessage, dismissed, fingerprint, type ReportOptions, type SlackMessage } from './slack-report.ts';
import { now, readAccount, readDocument, updateDocument, type Account } from './store.ts';

export type SlackResult = { ok: boolean; error?: string; [key: string]: unknown };
export type SlackCall = (operation: string, body: Record<string, unknown>) => Promise<SlackResult>;

// ---------------------------------------------------------------- Where the app answers
// The conversations this server answers in, from SLACK_ALLOWED_CHANNELS: Slack conversation ids separated
// by commas or spaces. An id is what Slack sends with every message and click (C… or G… for a channel,
// D… for a direct message), never a channel's name. `*` is every conversation.
//
// Left unset, a local server answers everywhere and a deployed one nowhere: a click here starts paid
// research, so a live server takes one only where it has been told to. A mention, a direct message and a
// click are all held to this one list (agent/channels/slack.ts), so a direct message is answered only
// when its own conversation is on it.
export function allowedChannels(env: NodeJS.ProcessEnv = process.env): 'any' | Set<string> {
  const named = (env.SLACK_ALLOWED_CHANNELS ?? '').split(/[\s,]+/).filter(Boolean);
  if (named.includes('*')) return 'any';
  if (!named.length) return env.VERCEL ? new Set<string>() : 'any';
  return new Set(named.map((id) => id.toUpperCase()));
}
export function channelAllowed(channelId: string | null | undefined, env: NodeJS.ProcessEnv = process.env) {
  const allowed = allowedChannels(env);
  return allowed === 'any' || (typeof channelId === 'string' && allowed.has(channelId.toUpperCase()));
}

// ---------------------------------------------------------------- Domains in a message
// Slack writes a link as <https://ramp.com|ramp.com>, an address as <mailto:ada@ramp.com|ada@ramp.com>,
// and a mention, a channel or a broadcast as <@U…>, <#C…> or <!here>. A domain Slack linked is taken as
// one. A bare word with a dot is taken only when its ending is not a file or a language name, so
// "next.js" or "notes.md" in a sentence never opens an account.
const NOT_A_SITE = new Set(['js', 'ts', 'tsx', 'jsx', 'mjs', 'cjs', 'py', 'rb', 'go', 'rs', 'md', 'json', 'yaml', 'yml', 'toml', 'csv', 'txt', 'pdf', 'png', 'jpg', 'jpeg', 'gif', 'svg', 'html', 'css', 'sh', 'sql', 'zip', 'log', 'lock', 'env']);
export function domainsIn(text: string): string[] {
  const found: string[] = [];
  const take = (candidate: string, linked: boolean) => {
    const result = normalizeDomain(candidate);
    if (!result.ok) return;
    if (!linked && NOT_A_SITE.has(result.domain.split('.').at(-1)!)) return;
    if (!found.includes(result.domain)) found.push(result.domain);
  };
  const rest = text.replace(/<([^<>|]+)(?:\|[^<>]*)?>/g, (_whole, target: string) => {
    if (!/^[@#!]/.test(target)) take(target.replace(/^mailto:/i, ''), true);
    return ' ';
  });
  for (const word of rest.split(/[\s,;()[\]{}"'“”‘’`*_~]+/)) {
    const bare = word.replace(/[.!?:]+$/, '');
    if (/^[^\s@]*@?[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(?:[/?#:]\S*)?$/i.test(bare) || /^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(bare)) take(bare, /^[a-z][a-z0-9+.-]*:\/\//i.test(bare));
  }
  return found;
}

// ---------------------------------------------------------------- Drafts asked for with the research
// A mention that names a domain gets its card with no model (agent/channels/slack.ts), so whether the rep
// also asked for outreach drafts is read here, from the words: “research ramp.com and draft outreach”.
// It decides one thing, which buttons the card offers. Nothing is started by it, and the button for
// research alone is always beside the one for both, so a wrong reading costs the rep nothing. Slack's own
// markup and anything that reads as a site are left out first, so a company called outreach.io asks for none.
//
// The words can say one of two things, or nothing. `drafts`: research and drafts. `research`: research
// alone, said outright, as in “research only” or “no drafts”. That second one matters when it comes after
// the first: a rep who asked for drafts and then says research only has taken the ask back.
const DRAFTS_ASKED = /\b(?:draft(?:s|ed|ing)?|outreach|write\s+(?:\S+\s+){0,3}?(?:e-?mail|note|message))\b/i;
const DRAFTS_DECLINED = /\b(?:no|not|without|don['’]?t|skip)\s+(?:\S+\s+){0,2}?(?:draft|outreach|e-?mail)/i;
const RESEARCH_ONLY = /\b(?:research\s+(?:only|alone)|(?:only|just)\s+(?:the\s+)?research|no\s+(?:more\s+)?(?:drafts?|outreach)|without\s+(?:the\s+|any\s+)?(?:drafts?|outreach)|(?:don['’]?t|do\s+not|skip)\s+(?:the\s+)?(?:draft(?:s|ing)?|outreach))\b/i;
export type DraftWords = 'drafts' | 'research' | null;
export function draftWords(text: string): DraftWords {
  const words = text.replace(/<[^<>]*>/g, ' ').replace(/\S+\.[a-z]{2,}\S*/gi, ' ');
  if (RESEARCH_ONLY.test(words)) return 'research';
  return DRAFTS_ASKED.test(words) && !DRAFTS_DECLINED.test(words) ? 'drafts' : null;
}
export const draftsAsked = (text: string) => draftWords(text) === 'drafts';

// ---------------------------------------------------------------- An ask that waits for its company
// “Research Acme and draft outreach” names no domain, so no card can carry the ask yet. The agent asks
// which company is meant, and the rep's answer is often a domain and nothing else, or “the first one”.
// Neither repeats the ask, and the card for a domain is posted with no model, from the words of that one
// message. So what a rep's words said about drafts is kept here while their company is being found, and
// the card reads it when it is opened, whichever way the domain arrives (openAccount).
//
// It is kept for one rep in one thread: the document is named by both, and holds both. A colleague who
// names the domain in the same thread, or the same rep in another thread, finds nothing. It lasts half an
// hour, which is longer than finding a company takes, and it is used up by the card it reaches. The rep's
// later word replaces the earlier one, so “research only” after an ask for drafts takes the ask back.
//
// Like the card's buttons it starts nothing. It decides which buttons the card offers, and a press decides
// what runs.
export const PENDING_ASK_MS = 30 * 60_000;
type PendingAsk = { v: 1; wants: 'drafts' | 'research'; channelId: string; threadTs: string; userId: string; at: string; usedAt?: string };
type AskPlace = { channelId: string; threadTs: string };
const askDocument = (place: AskPlace, userId: string) => `slack-asks/${threadKey(place.channelId, place.threadTs)}-${userId.toLowerCase().replace(/[^a-z0-9]+/g, '')}`;
// Keeps what this message's words say about drafts, when they say anything. A message that says nothing
// of them leaves an earlier ask as it stands.
export async function keepAsk(place: AskPlace, userId: string | undefined, text: string, nowMs = Date.now()): Promise<DraftWords> {
  const wants = draftWords(text);
  if (!wants || !userId) return null;
  await updateDocument<PendingAsk>(askDocument(place, userId), () => ({ v: 1, wants, channelId: place.channelId, threadTs: place.threadTs, userId, at: new Date(nowMs).toISOString() }));
  return wants;
}
// What this rep last said about drafts in this thread, while it still stands. It reads and changes nothing.
export async function pendingAsk(place: AskPlace, userId: string | undefined, nowMs = Date.now()): Promise<DraftWords> {
  if (!userId) return null;
  const ask = await readDocument<PendingAsk>(askDocument(place, userId));
  const stands = ask && !ask.usedAt && ask.channelId === place.channelId && ask.threadTs === place.threadTs && ask.userId === userId && nowMs - Date.parse(ask.at) <= PENDING_ASK_MS;
  return ask && stands ? ask.wants : null;
}
// The ask has reached its card, and no later card inherits it.
export async function clearAsk(place: AskPlace, userId: string | undefined) {
  if (userId) await updateDocument<PendingAsk>(askDocument(place, userId), (current) => (!current || current.usedAt ? false : { ...current, usedAt: now() }));
}

// ---------------------------------------------------------------- The thread's record
// What a thread remembers about its account. It is a shared document beside the accounts
// (slack-threads/<channel>-<thread>), so every server instance and the durable follower read the same one.
export type Thread = {
  key: string;
  domain: string;
  channelId: string;
  threadTs: string;
  teamId?: string;
  // The message that named the account. Slack can deliver one event twice, and the second posts nothing.
  mentionTs: string;
  // Held by the request that is posting the card, so two requests for one thread post one card.
  claim: string;
  askedBy?: string;
  // The card: the one message in the thread that shows the account.
  messageTs?: string;
  //   open       the card shows the record and nothing keeps it current
  //   following  a follower rewrites the card while the account's run is open
  //   dismissed  the rep turned the offer down. The thread holds no account, and may be given one again
  state: 'open' | 'following' | 'dismissed';
  // The follower that holds the card. A newer one replaces it, and the older one stops when it reads this.
  follower?: string;
  runId?: string;
  startedBy?: string;
  // What the card shows now (fingerprint in lib/slack-report.ts). The card is sent again only when it differs.
  shown?: string;
  // Slack refused the progress block once, so progress is drawn as text from then on.
  plain?: boolean;
  // Why the last request to start research was refused.
  note?: string;
  // The rep who named the account asked for outreach drafts with the research, so the card offers the
  // button that starts both. It is what was asked and starts nothing: only a press does. It is dropped
  // once a press has started a run, so the card a finished run leaves offers a plain refresh again.
  drafts?: boolean;
  // The clicks on Research or Refresh this card has taken, oldest first, each under Slack's own id for
  // the click (its trigger_id). One click delivered again carries the same id, is found here and starts
  // nothing. A new click, such as a Refresh once the run has closed, carries a new one. `by` is the
  // request that took it.
  taken?: { action: string; by: string; at: string }[];
  updatedAt: string;
};
export const threadKey = (channelId: string, threadTs: string) => `${channelId}-${threadTs}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const documentOf = (key: string) => 'slack-threads/' + key;
export const readThread = (key: string) => readDocument<Thread>(documentOf(key));
// The account a thread is about, when it has one. A dismissed offer leaves the thread without one.
export async function threadAccount(channelId: string, threadTs: string) {
  const thread = await readThread(threadKey(channelId, threadTs));
  return thread && thread.state !== 'dismissed' && thread.messageTs ? thread : null;
}
const changeThread = (key: string, change: (thread: Thread) => void | false) =>
  updateDocument<Thread>(documentOf(key), (current) => {
    if (!current) return false;
    const next = structuredClone(current);
    if (change(next) === false) return false;
    next.updatedAt = now();
    return next;
  });

// ---------------------------------------------------------------- Sending a card
// Slack's answers for a message whose blocks it will not take. The progress block is the one part newer
// than plain Block Kit, so a card refused with it is sent once more with progress as text.
const REFUSED = new Set(['invalid_blocks', 'invalid_blocks_format', 'msg_blocks_too_long']);
// The card's message no longer exists or cannot be edited, or the app's token is not accepted. Nothing
// can be shown there again, so a follower stops instead of asking for an hour.
const GONE = new Set(['message_not_found', 'cant_update_message', 'channel_not_found', 'is_archived', 'not_in_channel', 'edit_window_closed', 'not_authed', 'invalid_auth', 'account_inactive', 'token_revoked', 'missing_scope']);
type Sent = { ok: true; ts: string; message: SlackMessage; plain: boolean } | { ok: false; error: string; gone: boolean };
async function send(slack: SlackCall, operation: 'chat.postMessage' | 'chat.update', target: Record<string, unknown>, domain: string, account: Account | null, options: ReportOptions): Promise<Sent> {
  let plain = Boolean(options.plain);
  let message = accountMessage(domain, account, { ...options, plain });
  let result = await slack(operation, { ...target, text: message.text, blocks: message.blocks });
  if (!result.ok && !plain && REFUSED.has(String(result.error)) && message.blocks.some((block) => block.type === 'plan')) {
    plain = true;
    message = accountMessage(domain, account, { ...options, plain });
    result = await slack(operation, { ...target, text: message.text, blocks: message.blocks });
  }
  if (!result.ok) return { ok: false, error: String(result.error ?? 'unknown_error'), gone: GONE.has(String(result.error)) };
  return { ok: true, ts: typeof result.ts === 'string' ? result.ts : '', message, plain };
}
const isOpen = (account: Account | null) => account?.run.status === 'running' || account?.run.status === 'queued';

// ---------------------------------------------------------------- Opening
const CLAIM_MS = 60_000;
export type Place = { channelId: string; threadTs: string; teamId?: string };
export type Opened =
  // The card was posted. `follow` names the follower to start when a run is already open for the account.
  | { posted: true; thread: Thread; follow?: string }
  // Nothing was posted: this message was already handled, or the thread already has its account.
  | { posted: false; thread: Thread | null; reason: 'duplicate' | 'bound' };
// Whether the card offers research and drafts as one button is settled here, for every way a card is
// opened, from three things in this order:
//   `said`    what the words of the message that named the account say (draftWords). The channel passes it
//             for a message it answers with no model.
//   the ask   what this rep last said about drafts in this thread, while their company was being found
//             (pendingAsk). So a reply that is a domain and nothing else still carries an ask made earlier,
//             and “research only” said since takes it back.
//   `drafts`  the agent's word that the rep asked for drafts, from its tool. It is asked last: where the
//             rep's own words are on record, they decide.
// A standing ask is used up by the card it reaches. A card that was not posted leaves it standing.
export async function openAccount(slack: SlackCall, place: Place & { mentionTs: string; userId?: string; drafts?: boolean; said?: DraftWords }, domain: string): Promise<Opened> {
  const key = threadKey(place.channelId, place.threadTs);
  const claim = randomUUID();
  const standing = await pendingAsk(place, place.userId).catch(() => null);
  const drafts = (place.said ?? standing ?? (place.drafts ? 'drafts' : null)) === 'drafts';
  // The change can be applied more than once (see updateDocument), so each attempt decides afresh.
  const outcome: { reason: 'duplicate' | 'bound' } = { reason: 'bound' };
  const claimed = await updateDocument<Thread>(documentOf(key), (current) => {
    if (current && current.mentionTs === place.mentionTs) {
      outcome.reason = 'duplicate';
      return false;
    }
    // A thread with a card keeps its account. A claim that never posted one, because its request died
    // first, stops holding the thread after a minute.
    if (current && current.state !== 'dismissed' && (current.messageTs || Date.now() - Date.parse(current.updatedAt) < CLAIM_MS)) {
      outcome.reason = 'bound';
      return false;
    }
    return { key, domain, channelId: place.channelId, threadTs: place.threadTs, teamId: place.teamId, mentionTs: place.mentionTs, claim, askedBy: place.userId, state: 'open', ...(drafts ? { drafts: true } : {}), updatedAt: now() };
  });
  if (claimed?.claim !== claim) return { posted: false, thread: claimed, reason: outcome.reason };

  const account = await readAccount(domain);
  const sent = await send(slack, 'chat.postMessage', { channel: place.channelId, thread_ts: place.threadTs, unfurl_links: false, unfurl_media: false }, domain, account, { drafts }).catch((error): Sent => ({ ok: false, error: String((error as Error)?.message ?? error), gone: false }));
  if (!sent.ok || !sent.ts) {
    // No card, so the thread holds no account and the rep can name it again.
    await changeThread(key, (thread) => {
      if (thread.claim !== claim) return false;
      thread.state = 'dismissed';
      thread.mentionTs = '';
    });
    throw new Error('Slack did not take the account card for ' + domain + ': ' + (sent.ok ? 'no message ts returned' : sent.error));
  }
  // A run someone else started is already filling the record, so the card is kept current from the start.
  const follow = isOpen(account) ? randomUUID() : undefined;
  const thread = await changeThread(key, (saved) => {
    if (saved.claim !== claim) return false;
    Object.assign(saved, { messageTs: sent.ts, shown: fingerprint(sent.message), plain: sent.plain || undefined, state: follow ? 'following' : 'open', follower: follow, runId: follow ? account!.run.id : undefined });
  });
  // The card is posted, so what the rep said while their company was being found has reached it. A card
  // opened later for this rep in this thread starts from that message's own words.
  if (standing) await clearAsk(place, place.userId).catch(() => undefined);
  return { posted: true, thread: thread!, follow };
}

// ---------------------------------------------------------------- Confirming
// How many of a card's clicks are remembered. A click is delivered again within minutes, if at all.
const CLICKS_KEPT = 20;
export type Confirmed =
  // A run is open for the account, started by this click or already at work. `follow` names the follower to start.
  // `drafts` is set when this click started the run and the run was asked for outreach drafts too: it
  // names that run and the moment it began.
  | { ok: true; started: boolean; thread: Thread; follow: string; drafts?: { runId: string; since: string } }
  // No run was started. The card says why, unless `reason` is given: then the click was not one to act
  // on, and nothing was started, sent to Slack or changed.
  //   repeat  the card had already taken this click, and Slack delivered it again
  //   stale   the message is not the thread's card for this account: it was dismissed, or replaced by a
  //           later card, or belongs to another account
  | { ok: false; error: string; reason?: 'repeat' | 'stale' };
// `action` is Slack's id for the click, the same on every delivery of it. A click that carries none
// cannot be told from its own repeat, so a caller that can be reached twice always passes one.
//
// `options.outreach` is true for a press on the button that asks for outreach drafts with the research,
// and for nothing else. It is handed to startResearch as the entry page's combined request is
// (agent/channels/research.ts), so the run is asked for the same work whichever way in it came by.
export async function confirmResearch(slack: SlackCall, place: Place & { messageTs: string; userId?: string; action?: string }, domain: string, deliver: ResearchDelivery, options: { outreach?: boolean } = {}): Promise<Confirmed> {
  const key = threadKey(place.channelId, place.threadTs);
  const by = randomUUID();
  // The click is taken in one step with the check that it may be, so two deliveries of it that land
  // together start one run between them. The change can be applied more than once (see updateDocument),
  // so each attempt decides afresh.
  const click: { outcome: 'taken' | 'repeat' | 'stale' } = { outcome: 'taken' };
  const held = await updateDocument<Thread>(documentOf(key), (current) => {
    // Only the thread's own card starts research. A thread is never bound to another message by a click on it.
    if (current && (current.domain !== domain || current.messageTs !== place.messageTs || current.state === 'dismissed')) {
      click.outcome = 'stale';
      return false;
    }
    const before = place.action ? current?.taken?.find((entry) => entry.action === place.action) : undefined;
    click.outcome = before && before.by !== by ? 'repeat' : 'taken';
    if (before || (current && !place.action)) return false;
    const taken = [...(current?.taken ?? []), ...(place.action ? [{ action: place.action, by, at: now() }] : [])].slice(-CLICKS_KEPT);
    // A card with no thread record at all, as after a change of store, is taken up from the click itself:
    // nothing on record says the thread holds anything else.
    const next: Thread = current
      ? { ...current, taken, updatedAt: now() }
      : { key, domain, channelId: place.channelId, threadTs: place.threadTs, teamId: place.teamId, mentionTs: '', claim: by, askedBy: place.userId, messageTs: place.messageTs, state: 'open', taken, updatedAt: now() };
    return next;
  });
  if (click.outcome === 'stale') return { ok: false, reason: 'stale', error: `This message is not the card this thread keeps for ${domain}.` };
  if (click.outcome === 'repeat') return { ok: false, reason: 'repeat', error: 'This click was already taken.' };
  const started = await startResearch(domain, deliver, { outreach: options.outreach === true });
  const account = await readAccount(domain);
  const follow = started.ok ? randomUUID() : undefined;
  const note = started.ok ? undefined : started.error;
  // A start that was refused leaves the card offering what it offered. One that was taken has used the
  // ask up: the run is open, and the card it leaves behind offers a plain refresh.
  const drafts = started.ok ? undefined : held?.drafts;
  const sent = await send(slack, 'chat.update', { channel: place.channelId, ts: place.messageTs }, domain, account, { plain: held?.plain, note, drafts });
  const thread = await changeThread(key, (saved) => {
    saved.note = note;
    if (sent.ok) Object.assign(saved, { shown: fingerprint(sent.message), plain: sent.plain || undefined });
    if (started.ok) Object.assign(saved, { state: 'following', follower: follow, runId: started.run.id, startedBy: place.userId, drafts: undefined });
  });
  if (!started.ok) return { ok: false, error: started.error };
  // Drafts follow only a run this click started and that was asked for them: a run someone else already
  // had open was not, and neither is one on a server with no model to draft with.
  const asked = started.started && started.drafts ? { drafts: { runId: started.run.id, since: started.run.startedAt } } : {};
  return { ok: true, started: started.started, thread: thread!, follow: follow!, ...asked };
}

// The rep turned the offer down. Only an offer can be dismissed: a card that shows a saved account stays.
export async function dismissOffer(slack: SlackCall, place: Place & { messageTs: string; userId?: string }, domain: string) {
  const key = threadKey(place.channelId, place.threadTs);
  if (await readAccount(domain)) return { dismissed: false };
  const thread = await readThread(key);
  if (thread && (thread.domain !== domain || thread.messageTs !== place.messageTs || thread.state !== 'open')) return { dismissed: false };
  const message = dismissed(domain, place.userId);
  const result = await slack('chat.update', { channel: place.channelId, ts: place.messageTs, text: message.text, blocks: message.blocks });
  // The dismissal is kept even for a card that had no thread record, so a click on Research that
  // reaches the dismissed card late is refused (confirmResearch) instead of taken up.
  await updateDocument<Thread>(documentOf(key), (current) => {
    if (current && (current.domain !== domain || current.messageTs !== place.messageTs)) return false;
    const next: Thread = {
      ...(current ?? { key, domain, channelId: place.channelId, threadTs: place.threadTs, teamId: place.teamId, mentionTs: '', claim: randomUUID(), askedBy: place.userId, messageTs: place.messageTs }),
      state: 'dismissed',
      shown: fingerprint(message),
      updatedAt: now(),
    };
    return next;
  });
  return { dismissed: Boolean(result.ok) };
}

// ---------------------------------------------------------------- Keeping the card current
export type Synced = { done: boolean; updated: boolean; reason?: string };
// A follower lets go of its card: the card keeps what it shows, and nothing rewrites it until the next
// run is started from it. A follower that has been replaced lets go of nothing.
export const releaseCard = (key: string, follower: string) =>
  changeThread(key, (saved) => {
    if (saved.follower !== follower) return false;
    Object.assign(saved, { state: 'open', follower: undefined });
  });
// One look at the record. The card is sent to Slack only when what it would show has changed, and the
// follower is finished once the account's run has closed and the card shows how it ended.
//
// One change comes with no write to the record: a run that has saved nothing for twenty minutes is drawn
// as stopped (`stalled` in lib/slack-report.ts), and this look sends that card like any other. The run
// is still marked open, so the follower keeps looking, and a run that saves again is drawn at work again.
export async function syncAccount(slack: SlackCall, key: string, follower: string): Promise<Synced> {
  const thread = await readThread(key);
  if (!thread || !thread.messageTs) return { done: true, updated: false, reason: 'The thread holds no card.' };
  if (thread.state !== 'following' || thread.follower !== follower) return { done: true, updated: false, reason: 'Another follower holds the card, or none is wanted.' };
  const account = await readAccount(thread.domain);
  if (!account) return { done: true, updated: false, reason: 'No account record.' };
  let updated = false;
  // An ask for drafts that no press has taken up yet stays on the card, also when a run someone else
  // started closes under it.
  if (fingerprint(accountMessage(thread.domain, account, { plain: thread.plain, drafts: thread.drafts })) !== thread.shown) {
    const sent = await send(slack, 'chat.update', { channel: thread.channelId, ts: thread.messageTs }, thread.domain, account, { plain: thread.plain, drafts: thread.drafts });
    if (!sent.ok) {
      if (!sent.gone) return { done: false, updated: false, reason: sent.error };
      await releaseCard(key, follower);
      return { done: true, updated: false, reason: sent.error };
    }
    updated = true;
    await changeThread(key, (saved) => {
      if (saved.follower !== follower) return false;
      Object.assign(saved, { shown: fingerprint(sent.message), plain: sent.plain || undefined });
    });
  }
  if (isOpen(account)) return { done: false, updated };
  await releaseCard(key, follower);
  return { done: true, updated };
}
// Looks at the record every few seconds for a bounded while. The durable follower runs one of these as
// each of its steps (lib/slack-follow.ts), so a step ends well inside a function's lifetime.
export async function followFor(slack: SlackCall, key: string, follower: string, budgetMs: number, everyMs = 2500): Promise<Synced> {
  const until = Date.now() + budgetMs;
  let last: Synced = { done: false, updated: false };
  for (;;) {
    // A failed look is tried again at the next one. Slack answers a burst of updates with a rate limit.
    last = await syncAccount(slack, key, follower).catch((error): Synced => ({ done: false, updated: false, reason: String((error as Error)?.message ?? error).slice(0, 200) }));
    if (last.done || Date.now() + everyMs >= until) return last;
    await sleep(everyMs);
  }
}
