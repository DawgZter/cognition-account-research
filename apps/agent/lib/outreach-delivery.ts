// A saved draft, on its way out: to the rep's own Gmail as a draft, to the person as an email or a reply,
// or to them on LinkedIn as an invite or a message. Until now a draft only ever reached the rep. This is
// the one place one can leave from, and it is built so that nothing leaves on a guess:
//
//   An offer is what one rep may approve.  It is made from the saved records and nothing a model wrote:
//     the latest saved copy for a person (latestDraft in lib/outreach.ts), the recipient the account
//     record holds, and the sender read from the rep's own Gmail or pinned LinkedIn account
//     (lib/outreach-accounts.ts). It is a document of its own, outreach-offers/<id>, and it names the one
//     Slack user who may act on it. Making an offer writes to no provider and reaches nobody.
//
//   Only that rep's own press acts on it.  actOnOffer is called for a signed Slack click and for nothing
//     else. It holds the click against the offer's rep and conversation, and against the records as they
//     stand now: a newer draft, another recipient on file, another mailbox or a thread that has moved on
//     closes the offer instead of sending what the rep did not see.
//
//   One press writes at most once.  The offer is taken in one step with the check that it may be
//     (compare-and-set), and it remembers every click it has taken by Slack's id for the click, so a click
//     delivered twice does nothing the second time, also after a refusal. Then the target is taken in a
//     ledger of its own, outreach-targets/<hash>, keyed by what would arrive and where: the same text to
//     the same address, or an invite from one LinkedIn account to one profile. Another offer, another rep
//     or a later press cannot take it again. Only the press that holds both makes the one request.
//
//   What happened is said as it is known.  A provider's clear refusal wrote nothing: both are given back
//     and the rep can press again. A confirmed write is recorded as sent or saved. Anything else, a
//     timeout, a server error, an answer that confirms nothing, or a press that died part-way, stays
//     "not confirmed" for good: the rep is told to look, and nothing here sends it again.
//
// Slack is not known here. lib/slack-outreach.ts draws an offer for its rep and turns a click into a press.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { isAddress, mimeOf, type MailThread, type Written } from './gmail.ts';
import { latestDraft } from './outreach.ts';
import { linkedinSeat, mailboxOf, outreachSettings, type Actor, type Mailbox, type OutreachSettings, type Seat } from './outreach-accounts.ts';
import { now, readDocument, updateDocument } from './store.ts';
import { linkedinSlug, profileUrl } from './unipile.ts';

export type Channel = 'email' | 'linkedin';
// What a press can write: an email sent or saved as a draft, an invite or a message on LinkedIn.
export type Act = 'send' | 'save' | 'invite' | 'message';
export type Offer = {
  v: 1;
  id: string;
  channel: Channel;
  domain: string;
  // The person the draft is to, and the version of it this offer shows.
  person: string;
  draft: string;
  // The one Slack user who may act on it, and the conversation it was shown in.
  actor: Actor;
  place: { channelId: string; threadTs?: string };
  // Exactly who it goes to and from, as the review shows them: an email address or a LinkedIn profile
  // address, and the rep's mailbox or the name on their LinkedIn account (with its UniPile id).
  to: { name: string; address: string };
  from: { name: string; account?: string };
  // Exactly what goes: the subject of an email, and the text.
  subject?: string;
  text: string;
  // The mailbox's own Gmail signature goes under the text.
  signed?: boolean;
  // The conversation the email is a reply in, and the message it goes under.
  thread?: MailThread;
  // The recipient is this server's sandbox address or profile, not the person's own.
  sandbox?: boolean;
  //   offered      shown to the rep, and nothing has been asked of it
  //   working      a press holds it and its one request may be on its way
  //   sent, saved  the provider confirmed the write
  //   unconfirmed  the provider did not confirm it. Never tried again
  //   closed       discarded, or found already sent by another offer. `result.detail` says which
  state: 'offered' | 'working' | 'sent' | 'saved' | 'unconfirmed' | 'closed';
  act?: Act;
  claim?: { by: string; at: string };
  // Slack's ids for the clicks it has taken, oldest first.
  clicks?: string[];
  result?: { at: string; id?: string; detail?: string };
  createdAt: string;
  updatedAt: string;
};
// The ledger's record for one thing that can arrive once.
type Target = { v: 1; kind: Act; phase: 'claimed' | 'done' | 'unconfirmed' | 'released'; token: string; offer: string; by: Actor; at: string; id?: string };

// Stand-ins for the providers and the clock, for tests. `claimed` is told once a press holds the offer
// and before anything leaves, so the review can stop offering its buttons.
export type DeliveryDeps = {
  env?: NodeJS.ProcessEnv;
  settings?: OutreachSettings;
  now?: () => number;
  mailbox?: (actor: Actor, options?: { fresh?: boolean }) => Promise<Mailbox>;
  seat?: (actor: Actor) => Promise<Seat>;
  claimed?: (offer: Offer) => Promise<unknown>;
};
export const settingsOf = (deps: DeliveryDeps) => deps.settings ?? outreachSettings(deps.env);
const mailboxFor = (deps: DeliveryDeps, actor: Actor, options?: { fresh?: boolean }) => (deps.mailbox ? deps.mailbox(actor, options) : mailboxOf(actor, options, { env: deps.env }));
const seatFor = (deps: DeliveryDeps, actor: Actor) => (deps.seat ? deps.seat(actor) : linkedinSeat(actor, { env: deps.env }));

// An offer is good for a day. A working offer whose press never reported back is read as not confirmed.
export const OFFER_TTL_MS = 24 * 60 * 60_000;
export const WORKING_MS = 2 * 60_000;
const CLICKS_KEPT = 10;
const OFFERS = 'outreach-offers/';
const TARGETS = 'outreach-targets/';
const OFFER_ID = /^[a-f0-9]{24}$/;
const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const said = (error: unknown) => String((error as Error)?.message ?? error).replace(/\s+/g, ' ').slice(0, 200);
// Shape only: never a name, an address or a word of the copy.
const note = (event: Record<string, unknown>) => console.info('outreach ' + JSON.stringify(event));

export const readOffer = async (id: unknown) => (typeof id === 'string' && OFFER_ID.test(id) ? readDocument<Offer>(OFFERS + id) : null);
// An offer as it is to be read now: one left working past any request's lifetime is not confirmed.
export const asRead = (offer: Offer, nowMs = Date.now()): Offer => (offer.state === 'working' && nowMs - Date.parse(offer.claim?.at ?? offer.updatedAt) > WORKING_MS ? { ...offer, state: 'unconfirmed' } : offer);
// A change to an offer, as one step. Returning false leaves it as it is.
const change = (id: string, apply: (offer: Offer) => void | false) =>
  updateDocument<Offer>(OFFERS + id, (current) => {
    if (!current) return false;
    const next = structuredClone(current);
    if (apply(next) === false) return false;
    next.updatedAt = now();
    return next;
  });

// ---------------------------------------------------------------- Making an offer
// Why no offer was made. `note` is for whoever asked and names no address: a mailbox that was refused is
// in `address`, for the rep alone.
export type Prepared =
  | { ok: true; offer: Offer }
  | { ok: false; channel: Channel; reason: 'no_draft' | 'no_address' | 'off' | 'not_configured' | 'not_connected' | 'not_allowed' | 'error'; note: string; address?: string };
const MAIL_NOTE = {
  not_configured: 'Gmail is not set up on this server.',
  not_connected: 'The rep’s Gmail is not connected.',
  not_allowed: 'The Gmail account the rep connected is not one this server sends from.',
  error: 'Gmail could not be reached just now. Ask again in a moment.',
} as const;
const SEAT_NOTE = {
  not_configured: 'LinkedIn is not set up on this server.',
  not_connected: 'No LinkedIn account is connected for this rep on this server.',
  error: 'The rep’s LinkedIn account could not be confirmed just now.',
} as const;
// The same, said to the rep who pressed.
const MAIL_WHY = {
  not_configured: 'Gmail is not set up on this server, so nothing was written.',
  not_allowed: 'The Gmail account you connected is not one this server sends from, so nothing was written.',
  error: 'Gmail could not be reached just now, so nothing was written. Press again in a moment.',
} as const;
const SEAT_WHY = {
  not_configured: 'LinkedIn is not set up on this server, so nothing was sent.',
  not_connected: 'No LinkedIn account is connected for you on this server, so nothing was sent.',
  error: 'Your LinkedIn account could not be confirmed just now, so nothing was sent. Press again in a moment.',
} as const;

export type Ask = { domain: string; channel: Channel; person?: string; fresh?: boolean };
// Reads the draft, the recipient and the sender, and saves what the rep may approve. `fresh` asks for a
// new email where the mailbox already has a conversation with the person. It writes to no provider.
export async function prepareOffer(ask: Ask, actor: Actor, place: Offer['place'], deps: DeliveryDeps = {}): Promise<Prepared> {
  const { domain, channel } = ask;
  const no = (reason: Extract<Prepared, { ok: false }>['reason'], text: string, address?: string): Prepared => ({ ok: false, channel, reason, note: text, ...(address ? { address } : {}) });
  const found = await latestDraft(domain, ask.person);
  if (!found.ready) return no('no_draft', found.note);
  const settings = settingsOf(deps);
  const { draft, copy } = found;
  const at = now();
  const base = { v: 1 as const, id: randomBytes(12).toString('hex'), channel, domain, person: draft.person, draft: draft.id, actor, place, state: 'offered' as const, createdAt: at, updatedAt: at };
  let offer: Offer;
  if (channel === 'email') {
    const address = settings.sandbox.email ?? found.to.email?.toLowerCase();
    if (!isAddress(address)) return no('no_address', `No work email at ${domain} is on file for ${found.to.name}, so there is no address to send to. The account page shows what was looked up.`);
    const mailbox = await mailboxFor(deps, actor);
    if (!mailbox.ok) return no(mailbox.reason, MAIL_NOTE[mailbox.reason], mailbox.address);
    let thread: MailThread | null = null;
    try {
      if (!ask.fresh) thread = await mailbox.client.latestThread(address);
    } catch (error) {
      console.error('Gmail could not be searched for a conversation: ' + said(error));
      return no('error', 'Gmail could not be searched for an earlier conversation with this person just now. Ask again in a moment, or ask for it as a new email.');
    }
    // A mailbox whose signature cannot be read sends without one, and the review does not claim one.
    const signature = await mailbox.client.signature(mailbox.address).catch(() => '');
    offer = {
      ...base,
      to: { name: found.to.name, address },
      from: { name: mailbox.address },
      subject: thread ? 'Re: ' + thread.subject : copy.subject,
      text: copy.body,
      ...(signature ? { signed: true } : {}),
      ...(thread ? { thread } : {}),
      ...(settings.sandbox.email ? { sandbox: true } : {}),
    };
  } else {
    if (!settings.sendLinkedin) return no('off', 'Sending on LinkedIn is not switched on for this server. The note stays in the thread for the rep to use.');
    const slug = settings.sandbox.linkedin ?? linkedinSlug(found.to.linkedinUrl);
    if (!slug) return no('no_address', `No LinkedIn profile is on file for ${found.to.name}.`);
    const seat = await seatFor(deps, actor);
    if (!seat.ok) {
      if (seat.reason === 'error') console.error('The LinkedIn account could not be confirmed: ' + (seat.detail ?? ''));
      return no(seat.reason, SEAT_NOTE[seat.reason]);
    }
    offer = { ...base, to: { name: found.to.name, address: profileUrl(slug) }, from: { name: seat.name, account: seat.accountId }, text: copy.linkedin, ...(settings.sandbox.linkedin ? { sandbox: true } : {}) };
  }
  await updateDocument<Offer>(OFFERS + offer.id, (current) => (current ? false : offer));
  note({ step: 'offered', channel, reply: Boolean(offer.thread), sandbox: Boolean(offer.sandbox) });
  return { ok: true, offer };
}

// ---------------------------------------------------------------- The ledger
// What may arrive once, as a key. An email is the same text to the same address, whoever sends it and
// whether as a reply or not. A saved draft is the same text in the same mailbox and conversation. An
// invite is one LinkedIn account to one profile, whatever the note. A message is the same text to the
// same profile.
function targetOf(offer: Offer, act: Act) {
  const words = sha(offer.text.replace(/\s+/g, ' ').trim());
  const key =
    act === 'send'
      ? ['email', offer.to.address, words]
      : act === 'save'
        ? ['gmail-draft', offer.from.name, offer.to.address, offer.thread?.id ?? '', words]
        : act === 'invite'
          ? ['invite', offer.from.account ?? '', offer.to.address]
          : ['message', offer.to.address, words];
  return TARGETS + sha(JSON.stringify(key)).slice(0, 40);
}
// Takes the target for one press. Returns the record that stands in the way, or null when it was taken.
// Only a target nobody holds, or one a provider refused outright, can be taken.
async function claimTarget(name: string, offer: Offer, act: Act, token: string): Promise<Target | null> {
  const standing: { entry: Target | null } = { entry: null };
  const saved = await updateDocument<Target>(name, (current) => {
    standing.entry = current && current.phase !== 'released' ? current : null;
    if (standing.entry) return false;
    return { v: 1, kind: act, phase: 'claimed', token, offer: offer.id, by: offer.actor, at: now() };
  });
  return saved?.token === token ? null : (standing.entry ?? saved);
}
// Records how the press that holds the target ended. A record that is not that press's, or already says
// done, is left alone.
const settleTarget = (name: string, token: string, phase: Target['phase'], id?: string) =>
  updateDocument<Target>(name, (current) => {
    if (!current || current.token !== token || current.phase === 'done') return false;
    return { ...current, phase, at: now(), ...(phase === 'done' && id ? { id } : {}) };
  });

// ---------------------------------------------------------------- Acting on an offer
// One press of one button. `click` is Slack's id for the click, the same on every delivery of it.
export type Press = { act: Act | 'fresh' | 'discard'; userId: string; teamId?: string; channelId: string; click?: string };
export type Outcome =
  // The provider confirmed the write: `offer.state` is sent or saved.
  | { kind: 'done'; offer: Offer }
  // Nothing was written and the offer stands. `why` is for the rep.
  | { kind: 'again'; offer: Offer; why: string }
  // Nothing was written: the rep has to sign in to Gmail first. The offer stands.
  | { kind: 'signin'; offer: Offer }
  // The provider did not confirm the write. It is never tried again.
  | { kind: 'unconfirmed'; offer: Offer }
  // The offer now shows something else: a new email where it showed a reply.
  | { kind: 'changed'; offer: Offer }
  // The offer cannot be used, and this press wrote nothing. `why` is for the rep.
  | { kind: 'closed'; why: string }
  // The offer was already acted on. `offer` is how it stands.
  | { kind: 'state'; offer: Offer }
  // Someone other than the offer's rep pressed.
  | { kind: 'not_yours' }
  // This click was already taken. Nothing is done and nothing is said.
  | { kind: 'repeat' };

const GONE = 'This review can no longer be used. Nothing was sent. Ask for it again.';
const EXPIRED = 'This review is more than a day old, so nothing was sent. Ask for it again.';
const SUPERSEDED = 'The draft or the contact on file has changed since this review, so nothing was sent. Ask for the review again.';
const DISCARDED = 'Discarded. Nothing was sent.';
const NO_CLICK = 'Slack sent that press without its id, so it could not be told from a repeat and nothing was done. Press again.';
const STORE = 'This could not be recorded just now, so nothing was sent. Press again.';
const where = (channel: Channel) => (channel === 'email' ? 'Gmail' : 'LinkedIn');
const already = (offer: Offer, act: Act, standing: Target) => {
  const other = standing.by.userId !== offer.actor.userId ? ` by <@${standing.by.userId.replace(/[^A-Z0-9]/gi, '')}>` : '';
  if (standing.phase !== 'done') return `An earlier attempt to ${act === 'save' ? 'save this' : 'send this to ' + offer.to.name} was never confirmed, so it is not ${act === 'save' ? 'saved' : 'sent'} again from here. Check ${where(offer.channel)} first.`;
  if (act === 'save') return 'This draft is already in your Gmail drafts. Nothing was saved again.';
  if (act === 'invite') return `An invite to ${offer.to.name} was already sent from this LinkedIn account${other}. Nothing was sent again.`;
  return `This exact ${act === 'send' ? 'email' : 'message'} was already sent to ${offer.to.name}${other}. Nothing was sent again.`;
};

export async function actOnOffer(id: string, press: Press, deps: DeliveryDeps = {}): Promise<Outcome> {
  const nowMs = deps.now?.() ?? Date.now();
  const offer = await readOffer(id);
  // An offer is acted on where it was shown, by the rep it was shown to.
  if (!offer || offer.place.channelId !== press.channelId) return { kind: 'closed', why: GONE };
  if (offer.actor.userId !== press.userId || (press.teamId && press.teamId !== offer.actor.teamId)) return { kind: 'not_yours' };
  if (press.click && offer.clicks?.includes(press.click)) return { kind: 'repeat' };
  if (offer.state !== 'offered') return { kind: 'state', offer: asRead(offer, nowMs) };
  if (nowMs - Date.parse(offer.createdAt) > OFFER_TTL_MS) return { kind: 'closed', why: EXPIRED };

  if (press.act === 'discard') {
    const closed = await change(id, (current) => {
      if (current.state !== 'offered') return false;
      Object.assign(current, { state: 'closed', result: { at: now(), detail: 'discarded' } });
    });
    return closed?.result?.detail === 'discarded' ? { kind: 'closed', why: DISCARDED } : { kind: 'state', offer: asRead(closed ?? offer, nowMs) };
  }

  // The records as they stand now. The offer shows one version of one draft to one address: if any of
  // that has moved, the rep has not seen what would go.
  const settings = settingsOf(deps);
  const found = await latestDraft(offer.domain, offer.person);
  if (!found.ready || found.draft.id !== offer.draft) return { kind: 'closed', why: SUPERSEDED };
  if (offer.channel === 'email') {
    const address = settings.sandbox.email ?? found.to.email?.toLowerCase();
    if (address !== offer.to.address || found.copy.body !== offer.text || (!offer.thread && found.copy.subject !== offer.subject)) return { kind: 'closed', why: SUPERSEDED };
  } else {
    const slug = settings.sandbox.linkedin ?? linkedinSlug(found.to.linkedinUrl);
    if (!slug || profileUrl(slug) !== offer.to.address || found.copy.linkedin !== offer.text) return { kind: 'closed', why: SUPERSEDED };
  }

  if (press.act === 'fresh') {
    if (offer.channel !== 'email' || !offer.thread) return { kind: 'state', offer };
    const next = await change(id, (current) => {
      if (current.state !== 'offered' || !current.thread) return false;
      delete current.thread;
      current.subject = found.copy.subject;
    });
    return next?.state === 'offered' ? { kind: 'changed', offer: next } : { kind: 'state', offer: asRead(next ?? offer, nowMs) };
  }

  const act = press.act;
  if ((offer.channel === 'email') !== (act === 'send' || act === 'save')) return { kind: 'closed', why: GONE };
  if (!press.click) return { kind: 'again', offer, why: NO_CLICK };

  // The sender, asked for again and held against what the review showed. Everything that is only read
  // happens before the offer is taken, so a refusal here leaves nothing to give back.
  let write: () => Promise<Written>;
  if (offer.channel === 'email') {
    if (act === 'send' && !settings.sendEmail) return { kind: 'again', offer, why: 'Sending from Slack is not switched on for this server. Nothing was sent. It can be saved to your Gmail drafts.' };
    const mailbox = await mailboxFor(deps, offer.actor, { fresh: true });
    if (!mailbox.ok) return mailbox.reason === 'not_connected' ? { kind: 'signin', offer } : { kind: 'again', offer, why: MAIL_WHY[mailbox.reason] };
    if (mailbox.address !== offer.from.name) return { kind: 'closed', why: `Gmail is now connected as ${mailbox.address}, not as ${offer.from.name}, so nothing was sent. Ask for the review again.` };
    let mime: string;
    try {
      if (offer.thread) {
        const latest = await mailbox.client.latestThread(offer.to.address);
        if (latest?.id !== offer.thread.id || latest.messageId !== offer.thread.messageId) return { kind: 'closed', why: `Your conversation with ${offer.to.name} has a newer message than the one this review replies to, so nothing was sent. Ask for the review again.` };
      }
      const signature = offer.signed ? await mailbox.client.signature(mailbox.address) : '';
      if (offer.signed && !signature) throw new Error('The signature the review showed is not there now.');
      mime = mimeOf({ from: mailbox.address, to: offer.to.address, subject: offer.subject ?? '', text: offer.text, signature, ...(offer.thread ? { reply: { messageId: offer.thread.messageId, references: offer.thread.references } } : {}) });
    } catch (error) {
      console.error('Gmail could not be read before a write: ' + said(error));
      return { kind: 'again', offer, why: 'Gmail could not be read just now, so nothing was written. Press again in a moment.' };
    }
    const threadId = offer.thread?.id;
    write = () => (act === 'send' ? mailbox.client.send(mime, threadId) : mailbox.client.saveDraft(mime, threadId));
  } else {
    if (!settings.sendLinkedin) return { kind: 'again', offer, why: 'Sending on LinkedIn is not switched on for this server. Nothing was sent.' };
    const slug = linkedinSlug(offer.to.address);
    const seat = await seatFor(deps, offer.actor);
    if (!seat.ok) return { kind: 'again', offer, why: SEAT_WHY[seat.reason] };
    if (!slug) return { kind: 'closed', why: GONE };
    if (seat.accountId !== offer.from.account || seat.name !== offer.from.name) return { kind: 'closed', why: 'The LinkedIn account connected for you is not the one this review showed, so nothing was sent. Ask for the review again.' };
    // The member is looked up as the rep's account only now, after their press, and the write goes to
    // the id that lookup returned for this profile and to no other (lib/unipile.ts).
    write = () => (act === 'invite' ? seat.client.invite(seat.accountId, slug, offer.text) : seat.client.message(seat.accountId, slug, offer.text));
  }

  // 1. Take the offer, in one step with the check that it may be taken.
  const by = randomUUID();
  const click = press.click;
  const taken: { as: 'held' | 'repeat' | 'state' } = { as: 'held' };
  const held = await updateDocument<Offer>(OFFERS + id, (current) => {
    if (!current || current.state !== 'offered') {
      taken.as = current?.clicks?.includes(click) ? 'repeat' : 'state';
      return false;
    }
    if (current.clicks?.includes(click)) {
      taken.as = 'repeat';
      return false;
    }
    taken.as = 'held';
    return { ...current, state: 'working', act, claim: { by, at: now() }, clicks: [...(current.clicks ?? []), click].slice(-CLICKS_KEPT), updatedAt: now() };
  });
  if (taken.as === 'repeat') return { kind: 'repeat' };
  if (!held || held.claim?.by !== by) return held ? { kind: 'state', offer: asRead(held, nowMs) } : { kind: 'closed', why: GONE };
  // The offer is given back or settled only by the press that holds it.
  const settle = (apply: (current: Offer) => void) => change(id, (current) => (current.claim?.by === by ? apply(current) : false));
  const giveBack = async () =>
    (await settle((current) => {
      Object.assign(current, { state: 'offered' });
      delete current.act;
      delete current.claim;
    }).catch(() => null)) ?? held;
  if (deps.claimed) await Promise.resolve().then(() => deps.claimed!(held)).catch(() => undefined);

  // 2. Take the target.
  const target = targetOf(held, act);
  const token = randomUUID();
  let standing: Target | null;
  try {
    standing = await claimTarget(target, held, act, token);
  } catch (error) {
    console.error('The outreach ledger could not be written: ' + said(error));
    return { kind: 'again', offer: await giveBack(), why: STORE };
  }
  if (standing) {
    await settle((current) => void Object.assign(current, { state: 'closed', result: { at: now(), detail: standing!.phase === 'done' ? 'already ' + (act === 'save' ? 'saved' : 'sent') : 'an earlier attempt was not confirmed' } })).catch(() => null);
    note({ step: 'blocked', act, phase: standing.phase });
    return { kind: 'closed', why: already(held, act, standing) };
  }

  // 3. The one request.
  const written: Written = await Promise.resolve()
    .then(write)
    .catch((error): Written => {
      console.error('An outreach write did not finish: ' + said(error));
      return { ok: false, outcome: 'unknown', detail: 'It did not finish.' };
    });
  note({ step: 'written', act, channel: held.channel, outcome: written.ok ? 'ok' : written.outcome });

  if (written.ok) {
    const result = { at: now(), id: written.id.slice(0, 200) };
    const state = act === 'save' ? ('saved' as const) : ('sent' as const);
    // A ledger record left as claimed keeps the target closed, which is the safe way for this to fail.
    await settleTarget(target, token, 'done', result.id).catch((error) => console.error('The outreach ledger was not settled: ' + said(error)));
    const settled = await settle((current) => void Object.assign(current, { state, result })).catch(() => null);
    return { kind: 'done', offer: settled?.state === state ? settled : { ...held, state, result } };
  }
  if (written.outcome === 'unknown') {
    await settleTarget(target, token, 'unconfirmed').catch((error) => console.error('The outreach ledger was not settled: ' + said(error)));
    const settled = await settle((current) => void Object.assign(current, { state: 'unconfirmed', result: { at: now(), detail: written.detail } })).catch(() => null);
    return { kind: 'unconfirmed', offer: settled ?? { ...held, state: 'unconfirmed' } };
  }
  // A clear refusal: nothing was written, so both are given back and the rep can press again.
  await settleTarget(target, token, 'released').catch((error) => console.error('The outreach ledger was not settled: ' + said(error)));
  const back = await giveBack();
  if (written.outcome === 'signin') return { kind: 'signin', offer: back };
  return { kind: 'again', offer: back, why: `${where(held.channel)} did not take it, so nothing was ${act === 'save' ? 'saved' : 'sent'}: ${written.detail}` };
}
