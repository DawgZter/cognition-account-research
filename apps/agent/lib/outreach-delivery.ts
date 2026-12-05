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
//   Only that rep's own press acts on it.  actOnOffer is called for a signed Slack click, and for a press
//     on the web review by the browser session that rep opened from Slack (lib/web-review.ts), and for
//     nothing else. It holds the press against the offer's rep and the place it was shown in, and against
//     the records as they stand now: a newer draft, another recipient on file, another mailbox or a thread
//     that has moved on closes the offer instead of sending what the rep did not see.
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
//   On LinkedIn an offer is one of four things, and stays the one it was asked for.  The saved copy as a
//     connection note, which goes as an invitation with that note and as nothing else. The saved copy as
//     a message, which goes to someone the rep is connected with and as nothing else. Neither becomes the
//     other: where the rep's account stands to the person so that the one asked for cannot go, the offer
//     is still made, for the rep to read, edit or discard, and its review offers no way to send. An
//     invitation with no note, which needs no saved copy at all: it is a person on the record and nothing
//     else, and it carries no text anywhere, in the review, in the record or in the request. And the
//     saved copy as a comment under a post of that person's, or a reply under one comment there. The
//     words are always the saved copy of the outreach writer (lib/outreach.ts). Nothing here writes any,
//     and none come from the agent.
//
// Slack is not known here. lib/slack-outreach.ts draws an offer for its rep and turns a click into a press.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { isAddress, mimeOf, type MailThread, type Written } from './gmail.ts';
import { latestDraft, outreachContact, outreachReadback, sendHold } from './outreach.ts';
import { linkedinSeat, mailboxOf, outreachSettings, type Actor, type Mailbox, type OutreachSettings, type Seat } from './outreach-accounts.ts';
import { now, readDocument, updateDocument } from './store.ts';
import { linkedinPost, linkedinSlug, profileUrl, sameName, type Post, type Relation } from './unipile.ts';

export type Channel = 'email' | 'linkedin';
// What a LinkedIn offer is of: the saved copy as a connection note, the saved copy as a message, an
// invitation with no note, or the saved copy as a comment. It is what the rep asked for and never
// worked out from how they stand to the person.
export type LinkedinKind = 'note' | 'message' | 'connect' | 'comment';
// What a press can write: an email sent or saved as a draft, and on LinkedIn an invite, a message or a comment.
export type Act = 'send' | 'save' | 'invite' | 'message' | 'comment';
export type Offer = {
  v: 1;
  id: string;
  channel: Channel;
  // LinkedIn only. An offer saved before there was more than one kind is of the note.
  kind?: LinkedinKind;
  domain: string;
  // The person it is to, and the version of their draft this offer shows. An invitation with no note
  // shows no draft and has none.
  person: string;
  draft?: string;
  // The one Slack user who may act on it, and where it was shown: a Slack conversation, or the web app,
  // which is no conversation and is named `web`. A press from anywhere else finds the offer closed.
  actor: Actor;
  place: { channelId: string; threadTs?: string };
  // Exactly who it goes to and from, as the review shows them: an email address or a LinkedIn profile
  // address, and the rep's mailbox or the name on their LinkedIn account (with its UniPile id).
  to: { name: string; title?: string; address: string };
  from: { name: string; account?: string };
  // Exactly what goes: the subject of an email, and the text. An invitation with no note has no text.
  subject?: string;
  text: string;
  // LinkedIn: how the rep's account stood to the person when the review was made, which decides whether
  // the review offers a way to send what it is of. It never changes what it is of, and is read again at
  // the press.
  relation?: Relation;
  // A comment: the post it goes under, by LinkedIn's own number for it, the comment it replies under when
  // it is a reply, and what the review shows of the post.
  post?: { activity: string; comment?: string; url: string; author: string; excerpt: string };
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
  // The rep's own edit of the email, or of a LinkedIn note or message, made from this review
  // (lib/outreach-edit.ts). While one is being checked, or was saved and never came through, the text
  // above is not what would go, and no press writes it.
  edit?: OfferEdit;
  createdAt: string;
  updatedAt: string;
};
// One edit of an offer's words by its rep, from the editor opening to the checked text.
export type OfferEdit = {
  // One opening of the editor. The editor carries it, and only the latest one opened is taken.
  id: string;
  //   open      the editor was opened, and nothing of it has been taken
  //   checking  the rep's text is going through the server's checks and the save
  //   problem   the last text was not taken, or its check did not finish. `why` is for the rep
  //   reviewed  the offer now shows the checked text, which is the rep's own, word for word
  state: 'open' | 'checking' | 'problem' | 'reviewed';
  // The rep's text as they last gave it, kept so that it is never lost, and what tells the same
  // submission delivered twice from another one.
  subject?: string;
  body?: string;
  hash?: string;
  why?: string;
  // The version the text was saved as, and a version an earlier edit from this review was saved as.
  draft?: string;
  own?: string;
  // The saved edit is the latest version and the review was not moved on to it, so the text the offer
  // shows can no longer go.
  stuck?: boolean;
  // Only on an edit checked before a rep's text was saved word for word, when Prose reworded an edit and
  // an agent's turn reviewed that. Nothing writes either any more, and a review lives for a day:
  // `request` was the request whose turn reviewed it, and `reworded` says the text it then showed was
  // not word for word what the rep typed, which the review still tells them.
  request?: string;
  reworded?: boolean;
  // Where the outcome is drawn: the editor while it is open, and the review's own message.
  view?: string;
  hook?: string;
  message?: string;
  at: string;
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
// An edit left checking past any turn's lifetime is read as one whose check did not finish.
export const EDIT_CHECK_MS = 10 * 60_000;
export const UNFINISHED = 'The check of your edit did not finish, so it has no text to save or send yet. Press Edit draft and submit it again.';
export const editAsRead = (edit: OfferEdit | undefined, nowMs = Date.now()): OfferEdit | undefined =>
  edit?.state === 'checking' && nowMs - Date.parse(edit.at) > EDIT_CHECK_MS ? { ...edit, state: 'problem', why: UNFINISHED, ...(edit.draft ? { stuck: true } : {}) } : edit;
// A change to an offer, as one step. Returning false leaves it as it is.
export const changeOffer = (id: string, apply: (offer: Offer) => void | false) => (OFFER_ID.test(id) ? change(id, apply) : Promise.resolve(null));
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
  | { ok: false; channel: Channel; reason: 'no_person' | 'no_draft' | 'no_address' | 'no_post' | 'already' | 'pending' | 'off' | 'not_configured' | 'not_connected' | 'not_allowed' | 'error'; note: string; address?: string };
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

// `person` is a key or a name the rep used. `fresh` asks for a new email where the mailbox already has a
// conversation with the person. `kind` says what a LinkedIn offer is of, and `post` is the address of the
// post a comment goes under. `draft` is the id of one saved version, as the save answered with it: the
// offer is then of that version or is not made. It can pick a version and can never supply one, so the
// words are the record's as ever. A review shown after research a rep asked drafts with names the version
// that run saved the same way (draftOfRun below), so it is never an older draft or another request's.
//
// `kind` is what the rep asked for, and a note or a message that was asked for is never made the other.
// `either` is for a caller that has no word of the rep's on which of the two: the account page's LinkedIn
// review, and the review shown after research where the rep named neither. It is settled once, when the
// offer is made, from how the rep's account stands to the person: a message to a connection, and the note
// to anyone else. The offer then says which it is, and stays that. With no kind at all it is the note.
export type Ask = { domain: string; channel: Channel; person?: string; fresh?: boolean; kind?: LinkedinKind | 'either'; post?: string; draft?: string };
// A version's id is its person's key and its number, as writeDraft and saveRevision write it (lib/outreach.ts).
const VERSION_ID = /^(\S{2,80})-v(\d+)$/;
// A link as it reads in a Slack message, which wraps it and escapes its ampersands.
const linkOf = (value: unknown) => String(value ?? '').trim().replace(/^<|>$/g, '').split('|')[0].replaceAll('&amp;', '&');
// Reads the person, the saved copy where the offer has any, and the sender, and saves what the rep may
// approve. On LinkedIn it also reads, as the rep's own account, how they stand to the person or what the
// post is, so the review offers only what can go. It writes to no provider.
export async function prepareOffer(ask: Ask, actor: Actor, place: Offer['place'], deps: DeliveryDeps = {}): Promise<Prepared> {
  const { domain, channel } = ask;
  // An ask that named neither a note nor a message is read as the note until LinkedIn has said how the
  // two stand, and is settled then (below). One that named either is that from here on.
  const either = channel === 'linkedin' && ask.kind === 'either';
  const kind: LinkedinKind | undefined = channel === 'linkedin' ? (ask.kind && ask.kind !== 'either' ? ask.kind : 'note') : undefined;
  const no = (reason: Extract<Prepared, { ok: false }>['reason'], text: string, address?: string): Prepared => ({ ok: false, channel, reason, note: text, ...(address ? { address } : {}) });
  const settings = settingsOf(deps);
  if (channel === 'linkedin' && !settings.sendLinkedin) return no('off', 'Sending on LinkedIn is not switched on for this server.');
  // Who. A name the rep used becomes the key of one published person, or the offer is not made. An
  // invitation with no note has no draft to point at a person, so the record points at them.
  const named = ask.person || kind === 'connect' ? await outreachContact(domain, ask.person) : null;
  if (named && !named.ready) return no('no_person', named.note);
  // Which version, where one was named: the one a turn was just handed, so that the offer is of the
  // email that turn wrote. Its id says whose it is, and it has to be that person's.
  const version = kind === 'connect' || !ask.draft ? null : VERSION_ID.exec(ask.draft);
  const notAnId = `“${String(ask.draft ?? '').slice(0, 80)}” is not the id of a version saved for that person at ${domain}. Call it again with the id outreach returned, or with the person and no id for the latest version saved for them.`;
  if (ask.draft && kind !== 'connect' && (!version || (named && named.person !== version[1]))) return no('no_draft', notAnId);
  // What. The saved copy, read for every offer that carries words, and for none that does not.
  const found = kind === 'connect' ? null : await latestDraft(domain, named?.person ?? version?.[1]);
  if (found && !found.ready) return no('no_draft', found.note);
  // Only the latest version is ever offered. Where the one named is an earlier one, another request has
  // saved a newer one since, and the rep is not shown a draft this turn did not write as if it had. A
  // number past the latest names nothing that was saved.
  if (found && version && found.draft.id !== version[0]) return no('no_draft', Number(version[2]) > found.draft.version ? notAnId : `A newer version has been saved for ${found.to.name} since the one this turn returned, by another request, so no review was made of either. Tell the rep in one sentence that a newer draft for ${found.to.name} exists, and ask whether they want that one reviewed.`);
  const person = found?.draft.person ?? named?.person;
  const to = found?.to ?? named?.to;
  if (!person || !to) return no('no_draft', `Nothing is saved for ${domain} to review.`);
  const at = now();
  const base = { v: 1 as const, id: randomBytes(12).toString('hex'), channel, domain, person, ...(found ? { draft: found.draft.id } : {}), actor, place, state: 'offered' as const, createdAt: at, updatedAt: at };
  let offer: Offer;
  if (channel === 'email') {
    if (!found) return no('no_draft', `No draft is saved for ${domain}. Ask for one first.`);
    const copy = found.copy;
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
    const slug = settings.sandbox.linkedin ?? linkedinSlug(to.linkedinUrl);
    if (!slug) return no('no_address', `No LinkedIn profile is on file for ${to.name}.`);
    // An invitation with no note carries no words. Everything else carries the saved copy and only that.
    const words = kind === 'connect' ? '' : (found?.copy.linkedin ?? '');
    if (kind !== 'connect' && !words) return no('no_draft', `No LinkedIn copy is saved for ${to.name}. Ask for one first.`);
    const seat = await seatFor(deps, actor);
    if (!seat.ok) {
      if (seat.reason === 'error') console.error('The LinkedIn account could not be confirmed: ' + (seat.detail ?? ''));
      return no(seat.reason, SEAT_NOTE[seat.reason]);
    }
    const shown = { ...base, kind, to: { name: to.name, ...(to.title ? { title: to.title } : {}), address: profileUrl(slug) }, from: { name: seat.name, account: seat.accountId }, text: words, ...(settings.sandbox.linkedin ? { sandbox: true } : {}) };
    if (kind === 'comment') {
      const target = linkedinPost(linkOf(ask.post));
      if (!target) return no('no_post', 'That is not the address of one LinkedIn post, or of one comment on it. Ask the rep for the link to the post.');
      let post: Post;
      try {
        post = await seat.client.post(seat.accountId, target);
      } catch (error) {
        console.error('A LinkedIn post could not be read: ' + said(error));
        return no('no_post', 'That LinkedIn post could not be read as the rep’s account just now.');
      }
      // The copy was written to one person, so it goes under a post of theirs and under no other.
      if (!sameName(post.author.slug, slug)) return no('no_post', `That post is not by ${to.name}. A comment is offered only under a post by the person the copy was written for.`);
      if (!post.canComment) return no('no_post', 'LinkedIn does not let the rep’s account comment on that post.');
      offer = { ...shown, post: { ...target, url: post.url, author: post.author.name || to.name, excerpt: post.excerpt } };
    } else {
      // How the rep's account stands to the person, so the review offers what can go. Where LinkedIn
      // cannot be asked just now the review is still made, and the press asks again.
      let relation: Relation = 'unknown';
      try {
        relation = (await seat.client.member(seat.accountId, slug)).relation;
      } catch (error) {
        console.error('A LinkedIn member could not be read: ' + said(error));
      }
      if (relation === 'self') return no('no_address', `The LinkedIn profile on file for ${to.name} is the rep’s own.`);
      // An invitation with no note is the request and nothing else, so one that cannot go is not offered.
      // A note or a message has words the rep asked to see, and may still want to change or discard, so
      // its offer is made however the two stand. It stays the one that was asked for, and its review
      // offers a way to send only where that one can go (lib/slack-outreach.ts).
      if (kind === 'connect' && relation === 'pending') return no('pending', `An invitation from the rep to ${to.name} is already pending on LinkedIn, so there is nothing to send until it is answered.`);
      if (kind === 'connect' && relation === 'connected') return no('already', `The rep is already connected with ${to.name} on LinkedIn, so there is no invitation to send.`);
      // Where nobody said which of the two it is, it is the one that can go as they stand. Only then:
      // a note that was asked for stays a note to a connection, and a message that was asked for stays a
      // message to anyone else.
      offer = { ...shown, kind: either && relation === 'connected' ? 'message' : kind, relation };
    }
  }
  await updateDocument<Offer>(OFFERS + offer.id, (current) => (current ? false : offer));
  note({ step: 'offered', channel, kind: offer.kind, reply: Boolean(offer.thread), sandbox: Boolean(offer.sandbox) });
  return { ok: true, offer };
}

// The version a research run saved, when that run was asked for drafts and wrote one. A version says for
// itself which run's own turn had it written (`run`, set by writeDraft in lib/outreach.ts from the session
// Prose was asked in), so this is never worked out from which draft is newest or when it was saved:
// another thread drafting for the same account while the run is open leaves no such mark, and neither
// does a draft from before the run. It is the latest version that run saved. `latest` says whether it is
// still the latest version for its person: where another request has saved a newer one since, no review
// is made of either (prepareOffer), and the rep is told that instead.
export type RunDraft = { id: string; person: string; name: string; latest: boolean };
export async function draftOfRun(domain: string, runId: string): Promise<RunDraft | null> {
  // The versions that may be read, the latest first.
  const { drafts } = await outreachReadback(domain);
  const saved = drafts.find((draft) => draft.run === runId);
  if (!saved) return null;
  return { id: saved.id, person: saved.person, name: saved.to.name, latest: drafts.find((draft) => draft.person === saved.person)?.id === saved.id };
}

// The review for a rep who named no channel: the one shown when the drafts they asked for with research
// are ready. A draft is an email and a LinkedIn copy, and one review shows one of them. It is the email
// wherever an email can go. Only what is about the email itself falls through to LinkedIn: no work
// address on file for the person, or no Gmail on this server. A rep who has yet to sign in is told to,
// and is not handed LinkedIn instead. It is two calls to prepareOffer and nothing else, so it writes to
// no provider either.
//
// `kind` is the one the rep asked for on LinkedIn, where their words said: a note or a message. What
// falls through is then that one and never the other. Where they said neither, it is the one that can go
// as the two stand (`either` on Ask).
export async function prepareFirst(ask: Omit<Ask, 'channel' | 'kind' | 'post'> & { kind?: 'note' | 'message' }, actor: Actor, place: Offer['place'], deps: DeliveryDeps = {}): Promise<Prepared> {
  const { kind, ...version } = ask;
  const email = await prepareOffer({ ...version, channel: 'email' }, actor, place, deps);
  if (email.ok || (email.reason !== 'no_address' && email.reason !== 'not_configured') || !settingsOf(deps).sendLinkedin) return email;
  const linkedin = await prepareOffer({ ...version, channel: 'linkedin', kind: kind ?? 'either' }, actor, place, deps);
  return linkedin.ok ? linkedin : email;
}
// Why an offer of a note or a message cannot go as what it is: how the rep's account stood to the person
// when the offer was made, where that stands in the way, and null where it does not. A note goes as an
// invitation, which nobody already connected or already invited can be sent. A message goes to a
// connection. Where LinkedIn did not say how they stand, nothing stands in the way here, and LinkedIn
// answers at the press. Every review reads this, in Slack and on the account page, so neither offers a
// press that actOnOffer would refuse.
export function stopOf(offer: Pick<Offer, 'channel' | 'kind' | 'relation'>): 'connected' | 'pending' | 'not_connected' | null {
  if (offer.channel !== 'linkedin') return null;
  const kind = offer.kind ?? 'note';
  if (kind === 'message') return offer.relation === 'not_connected' || offer.relation === 'pending' ? offer.relation : null;
  if (kind === 'note') return offer.relation === 'connected' || offer.relation === 'pending' ? offer.relation : null;
  return null;
}
// Why no review was made, said to the rep it was for. `note` on the refusal is written for the agent, and
// names tools the rep has never heard of.
export function whyNoReview(refused: Extract<Prepared, { ok: false }>): string {
  const via = where(refused.channel);
  switch (refused.reason) {
    case 'no_person':
    case 'no_draft':
      return 'No draft is ready to review.';
    case 'no_address':
      return refused.channel === 'email' ? 'No work email is on file for the person the draft is to.' : 'No LinkedIn profile is on file for the person the draft is to.';
    case 'no_post':
      return 'That LinkedIn post cannot be commented on from here.';
    case 'already':
      return 'You are already connected with them on LinkedIn.';
    case 'pending':
      return 'Your invitation to them is still waiting for an answer on LinkedIn.';
    case 'off':
      return 'Sending on LinkedIn is not switched on here.';
    case 'not_configured':
      return `${via} is not set up on this server.`;
    case 'not_connected':
      return refused.channel === 'email' ? 'Your Gmail is not connected yet.' : 'No LinkedIn account is connected for you here.';
    case 'not_allowed':
      return refused.address ? `You are signed in to Gmail as ${refused.address}, which is not a mailbox this server sends from.` : 'The Gmail account you connected is not one this server sends from.';
    case 'error':
      return `${via} could not be reached just now.`;
  }
}

// ---------------------------------------------------------------- The ledger
// What may arrive once, as a key. An email is the same text to the same address, whoever sends it and
// whether as a reply or not. A saved draft is the same text in the same mailbox and conversation. An
// invite is one LinkedIn account to one profile, with a note or without one. A message is the same text
// to the same profile. A comment is the same text under the same post, or under the same comment there.
function targetOf(offer: Offer, act: Act) {
  const words = sha(offer.text.replace(/\s+/g, ' ').trim());
  const key =
    act === 'send'
      ? ['email', offer.to.address, words]
      : act === 'save'
        ? ['gmail-draft', offer.from.name, offer.to.address, offer.thread?.id ?? '', words]
        : act === 'invite'
          ? ['invite', offer.from.account ?? '', offer.to.address]
          : act === 'comment'
            ? ['comment', offer.post?.activity ?? '', offer.post?.comment ?? '', words]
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
  // The rep's own edit of these words, an email or a LinkedIn text, is being checked, or was saved and the
  // review was not moved on to it, so the text the review showed is not what would go. Nothing was
  // written. `offer.edit` says how the edit stands.
  | { kind: 'editing'; offer: Offer }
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
  if (standing.phase !== 'done') return `An earlier attempt to ${act === 'save' ? 'save this' : act === 'comment' ? 'post this' : 'send this to ' + offer.to.name} was never confirmed, so it is not ${act === 'save' ? 'saved' : act === 'comment' ? 'posted' : 'sent'} again from here. Check ${where(offer.channel)} first.`;
  if (act === 'save') return 'This draft is already in your Gmail drafts. Nothing was saved again.';
  if (act === 'invite') return `An invite to ${offer.to.name} was already sent from this LinkedIn account${other}. Nothing was sent again.`;
  if (act === 'comment') return `This exact comment was already posted there${other}. Nothing was posted again.`;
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
  // The rep is editing these words. Until their text has come through, the review's earlier text is not
  // the latest version, and a press on it would only be told that the draft has changed.
  const editing = editAsRead(offer.edit, nowMs);
  if (editing && (editing.state === 'checking' || (editing.state === 'problem' && editing.stuck))) return { kind: 'editing', offer: { ...offer, edit: editing } };

  // The records as they stand now. The offer shows one version of one draft to one address: if any of
  // that has moved, the rep has not seen what would go. An invitation with no note shows a person and no
  // draft, so it is held to the person, and to carrying no words at all.
  const settings = settingsOf(deps);
  const kind: LinkedinKind | undefined = offer.channel === 'linkedin' ? (offer.kind ?? 'note') : undefined;
  let ownSubject = offer.subject;
  if (kind === 'connect') {
    const who = await outreachContact(offer.domain, offer.person);
    const slug = who.ready ? (settings.sandbox.linkedin ?? linkedinSlug(who.to.linkedinUrl)) : null;
    if (!slug || profileUrl(slug) !== offer.to.address || offer.text || offer.draft) return { kind: 'closed', why: SUPERSEDED };
  } else {
    const found = await latestDraft(offer.domain, offer.person);
    if (!found.ready || found.draft.id !== offer.draft) return { kind: 'closed', why: SUPERSEDED };
    if (offer.channel === 'email') {
      const address = settings.sandbox.email ?? found.to.email?.toLowerCase();
      if (address !== offer.to.address || found.copy.body !== offer.text || (!offer.thread && found.copy.subject !== offer.subject)) return { kind: 'closed', why: SUPERSEDED };
      ownSubject = found.copy.subject;
    } else {
      const slug = settings.sandbox.linkedin ?? linkedinSlug(found.to.linkedinUrl);
      if (!slug || profileUrl(slug) !== offer.to.address || found.copy.linkedin !== offer.text) return { kind: 'closed', why: SUPERSEDED };
    }
  }

  if (press.act === 'fresh') {
    if (offer.channel !== 'email' || !offer.thread) return { kind: 'state', offer };
    const next = await change(id, (current) => {
      if (current.state !== 'offered' || !current.thread) return false;
      delete current.thread;
      current.subject = ownSubject;
    });
    return next?.state === 'offered' ? { kind: 'changed', offer: next } : { kind: 'state', offer: asRead(next ?? offer, nowMs) };
  }

  // A press does what its review is of, and nothing else: a note goes as an invitation and never as a
  // message, a message never as an invitation, an invitation with no note cannot become a message, and a
  // comment cannot become an invitation.
  const act = press.act;
  const allowed: Act[] = offer.channel === 'email' ? ['send', 'save'] : kind === 'comment' ? ['comment'] : kind === 'message' ? ['message'] : ['invite'];
  if (!allowed.includes(act)) return { kind: 'closed', why: GONE };
  if (!press.click) return { kind: 'again', offer, why: NO_CLICK };
  // The review shows the saved copy as Prose wrote it, whatever its punctuation. What is read for that is
  // the press that would send it, on exactly the words that would go (sendHold in lib/outreach.ts): the
  // subject of a new email and its body, the body alone of a reply, or the LinkedIn text. Held words are
  // not sent and the review stands, for the rep to edit. Saving to the rep's own Gmail drafts sends
  // nothing to anyone, so it is not held.
  const hold = act === 'save' ? null : sendHold(offer.channel === 'email' && !offer.thread ? (offer.subject ?? '') : '', offer.text);
  if (hold) return { kind: 'again', offer, why: hold };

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
    const post = offer.post;
    if (act === 'comment' && !post) return { kind: 'closed', why: GONE };
    // The member, or the post, is read again as the rep's account at the write, and the write goes to the
    // id that read returned for this profile or this post and to no other (lib/unipile.ts). An invitation
    // with no note is given no words: its request carries none.
    write = () =>
      act === 'invite'
        ? seat.client.invite(seat.accountId, slug, kind === 'connect' ? undefined : offer.text)
        : act === 'comment' && post
          ? seat.client.comment(seat.accountId, { activity: post.activity, ...(post.comment ? { comment: post.comment } : {}) }, offer.text, slug)
          : seat.client.message(seat.accountId, slug, offer.text);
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
