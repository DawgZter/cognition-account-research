// Outreach in Slack: the private review of what a rep asked to send, and the rep's own press that sends it.
//
// A rep asks in an account's thread for the email, the LinkedIn note or the LinkedIn message to go out, to
// connect with someone on LinkedIn with no note, or for the saved copy to go as a comment under that
// person's post. The agent can do one thing about that: ask for the rep to be shown a review
// (reviewFromTurn, agent/tools/review_outreach.ts). The review is made from the saved records
// (lib/outreach-delivery.ts), so the agent passes no text and no address, and it is shown to the rep who
// asked and to nobody else:
//
//   in a channel         as a message only that rep can see
//   in a direct message  as a message in the rep's own conversation with the app
//
// It shows exactly what would go: from which mailbox or LinkedIn account, to which address or profile,
// under which subject, in which existing conversation, with which words. Its buttons are the only way
// anything leaves. A press arrives as a signed Slack click (outreachClick), is held to the rep the review
// was made for, and writes at most once. What the review then shows is what is known: sent, saved,
// refused with the reason, or not confirmed.
//
// The review is the whole answer to the rep's message, in a channel as in a direct message: the turn ends
// when it is shown and the agent says nothing about it in the thread. A sentence there would say a review
// is waiting, to everyone, and would go on saying it after the review has become “Invite sent”. So what a
// rep meets is one message that changes in place: the review, their one press, and how it ended.
//
// Signing in is private in the same way. A rep's Gmail sign-in link is shown to that rep alone, and the
// grant it ends in is kept under their Slack user (lib/outreach-accounts.ts).
//
// Nothing here is reached by a message that nobody pressed a button on. The agent's turn can show a
// review and can never act on one.
//
// An email's review can also be edited by its rep, in an editor Slack opens over the thread (“The editor”
// below). What they type there is saved as a new version and goes through Prose and the review like any
// wording (lib/outreach-edit.ts), and the review then shows that checked text. The editor's own button
// saves to the rep's Gmail drafts and does nothing else. Sending stays where it was: the review's Send,
// with Slack's question before it.
//
// A LinkedIn note and a LinkedIn message are edited in the same editor, by the same road. Each is what
// the rep asked for and stays that: a note goes as an invitation, a message goes to a connection, and
// neither is turned into the other because of how the rep stands to the person. Where the one asked for
// cannot go, its review is shown all the same, to read, edit and discard, and says why it offers no way
// to send. LinkedIn has no drafts to save to, so that editor's own button, under the checked text, is
// Discard: it closes the review of that very text, as Discard on the review does, and can do nothing
// else. Drafting, editing and discarding write nothing to LinkedIn, and the review's own press is the one
// thing that sends.
//
// A rep who asks the agent for an email is handed it as its review, in the same turn: the agent passes
// the version outreach returned, and the review is of that version or is not made (reviewFromTurn). So
// the email is in front of them with its controls from the start, and is never a text in the thread that
// has to be asked for again before it can be edited or saved. A LinkedIn note or message they asked for
// is handed over the same way.
import { createHash } from 'node:crypto';
import type { Http } from './gmail.ts';
import { outreachContact, type EmailEdit } from './outreach.ts';
import { gmailSignIn, linkedinSeat, mailboxOf, type AccountDeps, type Actor } from './outreach-accounts.ts';
import { actOnOffer, draftOfRun, editAsRead, prepareFirst, prepareOffer, readOffer, settingsOf, stopOf, whyNoReview, type Act, type Ask, type Channel, type DeliveryDeps, type Offer, type Outcome } from './outreach-delivery.ts';
import { checkEdit, finishEdit, hasSubject, noteOpened, openEdit, reviewNotStarted, submitEdit, type EditDeps } from './outreach-edit.ts';
import { intentOf, moveIntent, type Intent } from './outreach-intent.ts';
import { createLink } from './rep-session.ts';
import { channelAllowed, threadAccount, type SlackCall, type SlackResult } from './slack-account.ts';
import type { TurnAuth } from './slack-ambient.ts';
import { mockPort } from './slack-api.ts';
import { accountOrigin, shownDate, type Block, type SlackMessage } from './slack-report.ts';
import type { ViewSubmission } from './slack-view.ts';
import { readAccount } from './store.ts';
import { linkedinSlug, profileUrl, type Conversation, type Member } from './unipile.ts';

// The controls a review carries. Their clicks arrive at the Slack channel's `onInteraction`.
export const OUTREACH_ACTION = {
  send: 'outreach_send',
  save: 'outreach_save',
  invite: 'outreach_invite',
  message: 'outreach_message',
  comment: 'outreach_comment',
  fresh: 'outreach_fresh',
  discard: 'outreach_discard',
  // Opens the editor on the review of an email, a LinkedIn note or a LinkedIn message. It writes nothing.
  edit: 'outreach_edit',
  // A link: to sign in, or to Gmail. Slack reports the click and there is nothing to do with it.
  link: 'outreach_link',
} as const;
// The editor's two views, by the id Slack returns with a submission: the fields, and the checked text.
export const EDIT_VIEW = { edit: 'outreach_editor', save: 'outreach_editor_save' } as const;
export const EDIT_VIEWS: readonly string[] = Object.values(EDIT_VIEW);
// The editor's fields, by the id of the block each is in.
export const FIELD = { subject: 'subject', body: 'body' } as const;
export const isOutreachAction = (actionId: string) => actionId.startsWith('outreach_');
const PRESS: Record<string, Act | 'fresh' | 'discard'> = {
  [OUTREACH_ACTION.send]: 'send',
  [OUTREACH_ACTION.save]: 'save',
  [OUTREACH_ACTION.invite]: 'invite',
  [OUTREACH_ACTION.message]: 'message',
  [OUTREACH_ACTION.comment]: 'comment',
  [OUTREACH_ACTION.fresh]: 'fresh',
  [OUTREACH_ACTION.discard]: 'discard',
};

// `webLink` stands in for the store when a test wants to see the link a rep is shown.
export type OutreachDeps = DeliveryDeps & { http?: Http; signIn?: (actor: Actor) => ReturnType<typeof gmailSignIn>; accounts?: AccountDeps; webLink?: (actor: Actor) => Promise<{ code: string }> };
const accountsOf = (deps: OutreachDeps): AccountDeps => deps.accounts ?? { env: deps.env };
const signInFor = (deps: OutreachDeps, actor: Actor) => (deps.signIn ? deps.signIn(actor) : gmailSignIn(actor, accountsOf(deps)));
const said = (error: unknown) => String((error as Error)?.message ?? error).replace(/\s+/g, ' ').slice(0, 200);

// ---------------------------------------------------------------- Text
// Record text is shown as text: Slack reads &, < and > as markup.
const esc = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const clip = (value: string | undefined, max: number) => {
  const text = (value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
};
const shown = (value: string | undefined, max: number) => esc(clip(value, max));
const plain = (text: string) => ({ type: 'plain_text', text, emoji: true });
const section = (text: string): Block => ({ type: 'section', text: { type: 'mrkdwn', text: text.slice(0, 2900) } });
// The copy, exactly as it would go: no markup is read in it, and its lines stay its lines.
const verbatim = (text: string): Block => ({ type: 'section', text: { type: 'plain_text', text: text.slice(0, 2900), emoji: false } });
const button = (actionId: string, value: string, label: string, extra: Record<string, unknown> = {}): Block => ({ type: 'button', action_id: actionId, value, text: plain(clip(label, 70)), ...extra });
const linkButton = (label: string, url: string): Block => ({ type: 'button', action_id: OUTREACH_ACTION.link, text: plain(label), url });
// A link in the text, with nothing in its address that Slack would read as the end of it.
const linked = (url: string, label: string) => `<${url.replace(/[<>|\s]/g, (character) => encodeURIComponent(character))}|${label}>`;
// Slack asks once more before a press that sends words, and says from whom and to whom. An invitation
// with no note carries none, and its review already is that question, so its press is not asked twice.
const confirming = (title: string, text: string, go: string) => ({ confirm: { title: plain(clip(title, 90)), text: plain(clip(text, 290)), confirm: plain(go), deny: plain('Cancel') } });
const gmailAt = (mailbox: string, folder: 'sent' | 'drafts') => `https://mail.google.com/mail/?authuser=${encodeURIComponent(mailbox)}#${folder}`;
// One or two lines of ordinary text, for what needs saying and has no controls.
export const noteCard = (text: string): SlackMessage => ({ text: clip(text, 300), blocks: [section(esc(text))] });

const REWORDED = 'Your edit was reworded when it was checked. Read it once more.';
// What a review's words are, as its rep reads it: a reply or an email, and on LinkedIn the note or the
// message that was asked for. An offer saved before a message was a kind of its own is of the note.
const isMessage = (offer: Offer) => offer.channel === 'linkedin' && offer.kind === 'message';
const wordOf = (offer: Offer) => (offer.channel === 'linkedin' ? (isMessage(offer) ? 'message' : 'note') : offer.thread ? 'reply' : 'email');
const whatOf = (offer: Offer) => (offer.channel === 'linkedin' ? 'LinkedIn ' : '') + wordOf(offer);
// Why a note or a message cannot go as what it is, said to its rep, from how their account stood to the
// person when the review was made (stopOf in lib/outreach-delivery.ts). Where LinkedIn did not say how
// they stand, nothing is said here and LinkedIn answers at the press.
function stoppedBy(offer: Offer): string | undefined {
  const stop = stopOf(offer);
  if (!stop) return undefined;
  if (isMessage(offer)) return stop === 'pending' ? 'Your invitation to them is waiting for their answer, so a message cannot go yet.' : 'You are not connected with them yet, so a message cannot go.';
  return stop === 'pending' ? 'Your invitation to them is waiting for their answer, so another cannot go.' : 'You are already connected with them, so an invitation cannot go.';
}

// ---------------------------------------------------------------- The review
// What one rep may approve, drawn from the offer and nothing else. `why` is why the last press wrote
// nothing, shown until the next one.
export function offerCard(offer: Offer, settings: { sendEmail: boolean }, why?: string): SlackMessage {
  const name = shown(offer.to.name, 80);
  const warning = why ? [section(':warning: ' + shown(why, 500))] : [];
  if (offer.channel === 'email') {
    const head = [`*${offer.thread ? 'Reply' : 'Email'} to ${name}*  ·  ${esc(offer.to.address)}`, `From ${esc(offer.from.name)}${offer.signed ? ', with your Gmail signature' : ''}`];
    if (offer.thread) head.push(`In “${shown(offer.thread.subject, 120)}”${offer.thread.at ? ', last message ' + shownDate(offer.thread.at.slice(0, 10)) : ''}`);
    if (offer.sandbox) head.push(`Sandbox: this goes to ${esc(offer.to.address)}, not to ${name}.`);
    if (!settings.sendEmail) head.push('Sending from Slack is off here. It can be saved to your Gmail drafts.');
    // The rep typed one text and the check kept another, so they are told to read it before it goes.
    if (offer.edit?.state === 'reviewed' && offer.edit.reworded) head.push(REWORDED);
    const what = offer.thread ? 'reply' : 'email';
    return {
      text: `Review: ${what} to ${clip(offer.to.name, 80)}`,
      blocks: [
        section(head.join('\n')),
        ...warning,
        section('*Subject*  ' + shown(offer.subject, 300)),
        verbatim(offer.text),
        {
          type: 'actions',
          block_id: 'outreach_actions',
          elements: [
            ...(settings.sendEmail ? [button(OUTREACH_ACTION.send, offer.id, offer.thread ? 'Send reply' : 'Send', { style: 'primary', ...confirming(`Send this ${what}?`, `From ${offer.from.name} to ${offer.to.address}.`, 'Send') })] : []),
            button(OUTREACH_ACTION.save, offer.id, 'Save as Gmail draft'),
            button(OUTREACH_ACTION.edit, offer.id, 'Edit draft'),
            ...(offer.thread ? [button(OUTREACH_ACTION.fresh, offer.id, 'New email instead')] : []),
            button(OUTREACH_ACTION.discard, offer.id, 'Discard'),
          ],
        },
      ],
    };
  }
  const kind = offer.kind ?? 'note';
  const sender = `${offer.from.name}’s LinkedIn`;
  const who = name + (offer.to.title ? '  ·  ' + shown(offer.to.title, 100) : '');
  const profile = linked(offer.to.address, 'profile');
  const sandbox = offer.sandbox ? [`Sandbox: this goes to the profile above, not to ${name}.`] : [];
  const controls = (...elements: Block[]): Block => ({ type: 'actions', block_id: 'outreach_actions', elements: [...elements, button(OUTREACH_ACTION.discard, offer.id, 'Discard')] });

  // The saved copy as a comment: whose post, how the post opens, and the words that would go under it.
  if (kind === 'comment' && offer.post) {
    const reply = Boolean(offer.post.comment);
    const author = shown(offer.post.author, 80);
    return {
      text: `Review: ${reply ? 'reply' : 'comment'} on ${clip(offer.post.author, 80)}’s post`,
      blocks: [
        section([`*${reply ? 'Reply under a comment on' : 'Comment on'} ${author}’s post*  ·  ${linked(offer.post.url, 'post')}`, `From ${esc(offer.from.name)}`, ...sandbox].join('\n')),
        ...warning,
        ...(offer.post.excerpt ? [section('The post opens: “' + shown(offer.post.excerpt, 280) + '”')] : []),
        verbatim(offer.text),
        controls(button(OUTREACH_ACTION.comment, offer.id, reply ? 'Post reply' : 'Post comment', { style: 'primary', ...confirming(reply ? 'Post this reply?' : 'Post this comment?', `In public, from ${sender}, on ${offer.post.author}’s post.`, 'Post') })),
      ],
    };
  }
  // An invitation with no note: a person, an account, and no words anywhere. The rep asked for exactly
  // this, and the review says all of it: who, from which account, with no note. One press sends it, and
  // Slack does not ask again. It is still the rep's own signed click, held and written once as any other.
  if (kind === 'connect')
    return {
      text: `Review: connection request to ${clip(offer.to.name, 80)}, with no note`,
      blocks: [
        section([`*Connection request to ${who}*  ·  ${profile}`, `From ${esc(offer.from.name)}, with no note`, ...sandbox].join('\n')),
        ...warning,
        controls(button(OUTREACH_ACTION.invite, offer.id, 'Send invite', { style: 'primary' })),
      ],
    };
  // The saved copy as a connection note or as a message: the one the rep asked for, and it stays that.
  // A note goes as an invitation with those words, and a message goes to a connection. Where the rep's
  // account stands to the person so that it cannot go, the review is still theirs to read, edit and
  // discard. It says why, and offers no way to send and no other way for the words to go.
  const asMessage = isMessage(offer);
  const stopped = stoppedBy(offer);
  const stands = stopped ? '' : asMessage && offer.relation === 'connected' ? ', who is connected with them' : !asMessage && offer.relation === 'not_connected' ? ', who is not connected with them yet' : '';
  const go = asMessage
    ? button(OUTREACH_ACTION.message, offer.id, 'Send message', { style: 'primary', ...confirming('Send this message?', `A message from ${sender} to ${offer.to.name}.`, 'Send message') })
    : button(OUTREACH_ACTION.invite, offer.id, 'Send invite', { style: 'primary', ...confirming('Send this invite?', `An invitation to connect, with this note, from ${sender} to ${offer.to.name}.`, 'Send invite') });
  return {
    text: `Review: ${whatOf(offer)} to ${clip(offer.to.name, 80)}`,
    blocks: [
      section([`*LinkedIn ${wordOf(offer)} to ${who}*  ·  ${profile}`, `From ${esc(offer.from.name)}${stands}`, ...(stopped ? [stopped] : []), ...sandbox, ...(offer.edit?.state === 'reviewed' && offer.edit.reworded ? [REWORDED] : [])].join('\n')),
      ...warning,
      verbatim(offer.text),
      controls(...(stopped ? [] : [go]), button(OUTREACH_ACTION.edit, offer.id, 'Edit draft')),
    ],
  };
}

// An offer that has been acted on, as it stands: at work, sent, saved, not confirmed or closed.
export function stateCard(offer: Offer): SlackMessage {
  const name = shown(offer.to.name, 80);
  const email = offer.channel === 'email';
  const via = email ? 'Gmail' : 'LinkedIn';
  const commented = offer.act === 'comment';
  const what = offer.act === 'save' ? 'draft' : offer.act === 'invite' ? 'invite' : offer.act === 'message' ? 'message' : commented ? (offer.post?.comment ? 'reply' : 'comment') : offer.thread ? 'reply' : 'email';
  // A comment goes under a post, in public, and not to a person.
  const under = commented ? `${clip(offer.post?.author ?? offer.to.name, 80)}’s post` : '';
  if (offer.state === 'working') return noteCard(`${offer.act === 'save' ? 'Saving the draft' : commented ? `Posting the ${what} on ${under}` : 'Sending the ' + what + ' to ' + clip(offer.to.name, 80)}…`);
  if (offer.state === 'saved')
    return {
      text: `Saved to your Gmail drafts, to ${clip(offer.to.name, 80)}. Nothing was sent.`,
      blocks: [section(`*Saved to your Gmail drafts*  ·  to ${name}\nIn ${esc(offer.from.name)}. Nothing was sent.`), { type: 'actions', elements: [linkButton('Open drafts', gmailAt(offer.from.name, 'drafts'))] }],
    };
  if (offer.state === 'sent') {
    if (commented) return { text: `${what === 'reply' ? 'Reply' : 'Comment'} posted on ${under}`, blocks: [section(`*${what === 'reply' ? 'Reply' : 'Comment'} posted on ${esc(under)}*\nFrom ${esc(offer.from.name)} on LinkedIn.`), ...(offer.post ? [{ type: 'actions', elements: [linkButton('Open post', offer.post.url)] }] : [])] };
    if (!email) return { text: `${what === 'invite' ? 'Invite' : 'Message'} sent to ${clip(offer.to.name, 80)}`, blocks: [section(`*${what === 'invite' ? 'Invite' : 'Message'} sent to ${name}*\nFrom ${esc(offer.from.name)} on LinkedIn${offer.kind === 'connect' ? ', with no note' : ''}.`)] };
    return {
      text: `${offer.thread ? 'Reply' : 'Email'} sent to ${clip(offer.to.name, 80)}`,
      blocks: [
        section(`*${offer.thread ? 'Reply' : 'Email'} sent to ${name}*  ·  ${esc(offer.to.address)}\nFrom ${esc(offer.from.name)}${offer.thread ? `, in “${shown(offer.thread.subject, 120)}”` : ''}`),
        { type: 'actions', elements: [linkButton('Open Gmail', gmailAt(offer.from.name, 'sent'))] },
      ],
    };
  }
  if (offer.state === 'unconfirmed') {
    if (commented) return { text: `Not confirmed: the ${what} on ${under}`, blocks: [section(`:warning: *Not confirmed*\nLinkedIn did not confirm the ${what} on ${esc(under)}. Check the post before you write there again. It is not posted again from here.`)] };
    const look = offer.act === 'save' ? 'Check your drafts in Gmail. It is not saved again from here.' : `Check ${email ? 'Sent in Gmail' : 'LinkedIn'} before you write to them again. It is not sent again from here.`;
    return { text: `Not confirmed: the ${what} to ${clip(offer.to.name, 80)}`, blocks: [section(`:warning: *Not confirmed*\n${via} did not confirm the ${what} to ${name}. ${look}`)] };
  }
  return noteCard(offer.result?.detail === 'discarded' ? 'This review was discarded. Nothing was sent.' : 'This review is closed. Nothing more is sent from it.');
}

// A rep's own sign-in link. Only they are shown it.
export const signInCard = (url: string): SlackMessage => ({
  text: 'Connect Gmail',
  blocks: [section('*Connect Gmail*\nOnly you see this. Sign in with the mailbox you send from.'), { type: 'actions', elements: [linkButton('Connect Gmail', url)] }],
});

// A rep's own link to the web app. Only they are shown it, and it opens the app as them once
// (lib/rep-session.ts). The code rides after the `#`, which a browser keeps to itself: it is in no request
// line, no server log and no referrer.
export const webLinkCard = (url: string): SlackMessage => ({
  text: 'Open the web app as you',
  blocks: [section('*Open the web app as you*\nOnly you see this. It works once, within ten minutes. That browser can then send from your accounts, after your review.'), { type: 'actions', elements: [linkButton('Open web app', url)] }],
});
export const webLinkUrl = (code: string, env?: NodeJS.ProcessEnv) => `${accountOrigin(env)}/link#code=${code}`;

// ---------------------------------------------------------------- The review, while its words are edited
// While the rep's own text is being checked the review offers nothing to press: the text it showed is no
// longer the latest version, and the checked one is not there yet. It says only that, and only once the
// text was in fact taken for checking.
const checkingCard = (offer: Offer): SlackMessage => noteCard(`Checking your changes to the ${whatOf(offer)} to ${clip(offer.to.name, 80)}…`);
// An edit that was saved and never came through. The text the review showed cannot go any more, so it is
// not shown as if it could. The rep's own text is kept, and the editor opens on it.
function stuckCard(offer: Offer, why?: string): SlackMessage {
  const what = whatOf(offer).replace(/^[a-z]/, (letter) => letter.toUpperCase());
  return {
    text: `${what} to ${clip(offer.to.name, 80)}: your edit has not been checked`,
    blocks: [
      section(`*${what} to ${shown(offer.to.name, 80)}*  ·  ${offer.channel === 'linkedin' ? linked(offer.to.address, 'profile') : esc(offer.to.address)}\nFrom ${esc(offer.from.name)}`),
      section(':warning: ' + shown(why ?? 'Your edit has not been checked, so it has no text to save or send yet.', 500)),
      { type: 'actions', block_id: 'outreach_actions', elements: [button(OUTREACH_ACTION.edit, offer.id, 'Edit draft'), button(OUTREACH_ACTION.discard, offer.id, 'Discard')] },
    ],
  };
}
// The review as it stands, whichever of those it is. Every redraw of an open review goes through here.
export function reviewCard(offer: Offer, settings: { sendEmail: boolean }, why?: string, nowMs?: number): SlackMessage {
  const edit = editAsRead(offer.edit, nowMs);
  if (edit?.state === 'checking') return checkingCard(offer);
  if (edit?.state === 'problem' && edit.stuck) return stuckCard(offer, edit.why);
  return offerCard(offer, settings, why ?? (edit?.state === 'problem' ? edit.why : undefined));
}

// ---------------------------------------------------------------- The editor
// A Slack modal, opened for the rep who pressed Edit draft and seen by nobody else. Who it goes to and
// from stays fixed and in view. A new email's subject and text are the two fields. A reply keeps its
// conversation's subject, so its text is the one field. A LinkedIn note or message is its text and
// nothing else, so that is its one field too, named for which of the two it is.
//
// What the editor carries back is the review's id and this opening's, the conversation the review was
// shown in, and a mark of the text it displayed. The first two say which record to read, and everything
// that decides anything is read from that record. The conversation is there for the Slack ingress, which
// forwards only what belongs to a conversation it is set to. The mark lets a save be refused where the
// review has moved on from the text this editor showed.
//
// The checked text's view has one button, and what that button does is written into what the view
// carries, by this file, when the view is made: nothing for an email, whose button saves to Gmail drafts,
// and `a: 'discard'` for a LinkedIn note or message, whose button discards. Slack returns it as it was
// written, inside what it signed, so a submission says for itself which of the two it is. It is then
// held to the record as well: a save is taken only for an email's review and a discard only for a
// LinkedIn note's or message's, so neither can be read as the other, and neither is anything else.
type EditMeta = { o: string; e: string; c: string; t: string; a?: 'discard' };
const markOf = (offer: Offer) => createHash('sha256').update(JSON.stringify([offer.draft ?? '', offer.subject ?? '', offer.text])).digest('hex').slice(0, 16);
const metaOf = (offer: Offer, edit: string, action?: 'discard') => {
  const meta: EditMeta = { o: offer.id, e: edit, c: offer.place.channelId, t: markOf(offer), ...(action ? { a: action } : {}) };
  return JSON.stringify(meta);
};
function metaIn(raw: string): EditMeta | null {
  try {
    const meta = JSON.parse(raw) as Partial<EditMeta> | null;
    return meta && typeof meta.o === 'string' && typeof meta.e === 'string' && typeof meta.c === 'string' ? { o: meta.o, e: meta.e, c: meta.c, t: typeof meta.t === 'string' ? meta.t : '', ...(meta.a === 'discard' ? { a: 'discard' as const } : {}) } : null;
  } catch {
    return null;
  }
}
type View = Record<string, unknown>;
const modal = (callbackId: string, title: string, blocks: Block[], more: { submit?: string; close?: string; meta?: string } = {}): View => ({
  type: 'modal',
  callback_id: callbackId,
  title: plain(clip(title, 24)),
  close: plain(more.close ?? 'Close'),
  ...(more.submit ? { submit: plain(clip(more.submit, 24)) } : {}),
  ...(more.meta ? { private_metadata: more.meta } : {}),
  blocks,
});
const route = (offer: Offer): Block =>
  section(
    (offer.channel === 'linkedin'
      ? [
          `*To*  ${shown(offer.to.name, 80)}${offer.to.title ? '  ·  ' + shown(offer.to.title, 100) : ''}  ·  ${linked(offer.to.address, 'profile')}`,
          `*From*  ${esc(offer.from.name)} on LinkedIn`,
          ...(offer.sandbox ? [`Sandbox: this goes to the profile above, not to ${shown(offer.to.name, 80)}.`] : []),
        ]
      : [
          `*To*  ${shown(offer.to.name, 80)}  ·  ${esc(offer.to.address)}`,
          `*From*  ${esc(offer.from.name)}${offer.signed ? ', with your Gmail signature' : ''}`,
          ...(offer.thread ? [`*In*  “${shown(offer.thread.subject, 120)}”`] : []),
          ...(offer.sandbox ? [`Sandbox: this goes to ${esc(offer.to.address)}, not to ${shown(offer.to.name, 80)}.`] : []),
        ]
    ).join('\n'),
  );
// A view's title and its field's label, from what the review is of: “Edit email”, “Edit reply”, “Edit
// note”, “Edit message”, and the same four to review.
const titled = (offer: Offer, verb: 'Edit' | 'Review') => `${verb} ${wordOf(offer)}`;
const labelled = (offer: Offer) => wordOf(offer).replace(/^[a-z]/, (letter) => letter.toUpperCase());
const field = (block: string, label: string, value: string, more: Record<string, unknown>): Block => ({
  type: 'input',
  block_id: block,
  label: plain(label),
  element: { type: 'plain_text_input', action_id: 'value', ...(value ? { initial_value: value.slice(0, 3000) } : {}), ...more },
});
// The fields, opened on the review's own text or on the rep's last text where that was not taken. `why`
// is why it was not. A text refused as it is submitted is said under its own field by Slack instead.
export function editorView(offer: Offer, edit: string, text: EmailEdit, why?: string): View {
  return modal(
    EDIT_VIEW.edit,
    titled(offer, 'Edit'),
    [route(offer), ...(why ? [section(':warning: ' + shown(why, 500))] : []), ...(text.subject === undefined ? [] : [field(FIELD.subject, 'Subject', text.subject, { max_length: 150 })]), field(FIELD.body, labelled(offer), text.body, { multiline: true, max_length: 3000 })],
    { submit: 'Review changes', close: 'Cancel', meta: metaOf(offer, edit) },
  );
}
// Shown from the moment a text is taken until its check ends. It has nothing to submit.
export const checkingView = (offer: Offer, edit: string): View =>
  modal(EDIT_VIEW.edit, titled(offer, 'Edit'), [route(offer), section('Checking your changes. This can take a minute. You can close this: your review in the thread shows the result.')], { meta: metaOf(offer, edit) });
// The checked text, as it would be saved, with the one thing this view does: save it to the rep's Gmail
// drafts. It sends nothing. `unchanged` is a submission that changed nothing, which was not checked again.
//
// The checked text of a LinkedIn note or message is shown the same way. LinkedIn has no drafts to save
// to, so the one thing that view does is discard: its button closes the review of the text it shows, as
// Discard on the review in the thread does, and sends and writes nothing (discardSubmitted). Sending
// stays on the review in the thread, which shows the same final text. Where the text cannot go as what
// it is, the view says why, as the review does.
export function reviewedView(offer: Offer, edit: string, unchanged = false): View {
  const note = unchanged ? 'Nothing was changed. This is the text as it was reviewed.' : offer.edit?.reworded ? REWORDED : 'Checked. It stands as you wrote it.';
  if (offer.channel === 'linkedin')
    return modal(EDIT_VIEW.save, titled(offer, 'Review'), [route(offer), section(`${note} ${stoppedBy(offer) ?? 'Send it from your review in the thread.'}`), verbatim(offer.text)], { submit: 'Discard', meta: metaOf(offer, edit, 'discard') });
  return modal(EDIT_VIEW.save, titled(offer, 'Review'), [route(offer), section(note), section('*Subject*  ' + shown(offer.subject, 300)), verbatim(offer.text)], { submit: 'Save to Gmail drafts', meta: metaOf(offer, edit) });
}
// An editor with nothing left to do in it.
export const noteView = (text: string): View => modal(EDIT_VIEW.edit, 'Edit draft', [section(shown(text, 500))]);

// ---------------------------------------------------------------- Showing something to one person
export type Where = { channelId: string; threadTs?: string; userId: string };
const isDirect = (channelId: string) => /^D/i.test(channelId);
const call = (slack: SlackCall, operation: string, body: Record<string, unknown>) => slack(operation, body).catch((error) => ({ ok: false, error: said(error) }));
// In the rep's own direct conversation with the app everything is theirs alone, so it is an ordinary
// message, which stays. Anywhere else it is a message only they can see.
export async function privately(slack: SlackCall, where: Where, message: SlackMessage) {
  const body = { channel: where.channelId, ...(where.threadTs ? { thread_ts: where.threadTs } : {}), text: message.text, blocks: message.blocks };
  const result = isDirect(where.channelId) ? await call(slack, 'chat.postMessage', { ...body, unfurl_links: false, unfurl_media: false }) : await call(slack, 'chat.postEphemeral', { ...body, user: where.userId });
  if (!result.ok) console.error('A private Slack message was not delivered: ' + String(result.error ?? 'unknown').slice(0, 80));
  return Boolean(result.ok);
}
// Slack's own address for answering a click, which is the only way to change a message only one person
// can see. Anything else is not posted to. The loopback test stands in for it on this machine.
const hookAllowed = (url: string) => {
  try {
    const hook = new URL(url);
    return (hook.protocol === 'https:' && hook.hostname === 'hooks.slack.com') || (mockPort() !== null && hook.protocol === 'http:' && hook.hostname === '127.0.0.1' && hook.port === String(mockPort()));
  } catch {
    return false;
  }
};
async function throughHook(url: string | undefined, body: Record<string, unknown>, http: Http) {
  if (!url || !hookAllowed(url)) return false;
  try {
    return (await http(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(8_000) })).ok;
  } catch {
    return false;
  }
}
// One private message of one rep's, and the two ways Slack gives of changing it: the address a click on
// it was answered at, and its own ts in a direct conversation.
type Spot = Where & { hook?: string; messageTs?: string };
// The message is redrawn where it is. Where that cannot be done, what it would show is said anew.
async function redraw(slack: SlackCall, spot: Spot, message: SlackMessage, http: Http) {
  if (await throughHook(spot.hook, { replace_original: true, text: message.text, blocks: message.blocks }, http)) return true;
  if (isDirect(spot.channelId) && spot.messageTs && (await call(slack, 'chat.update', { channel: spot.channelId, ts: spot.messageTs, text: message.text, blocks: message.blocks })).ok) return true;
  return privately(slack, { channelId: spot.channelId, threadTs: spot.threadTs, userId: spot.userId }, message);
}
// Where a review's own message is, as its record holds it from the last press on it.
const spotOf = (offer: Offer): Spot => ({ channelId: offer.place.channelId, threadTs: offer.place.threadTs, userId: offer.actor.userId, hook: offer.edit?.hook, messageTs: offer.edit?.message });

// ---------------------------------------------------------------- A press
// A click on a review, as Slack signed it.
export type Click = { actionId: string; value?: string; userId: string; teamId?: string; channelId: string; threadTs?: string; messageTs?: string; triggerId?: string; responseUrl?: string };
// What the press came to, for the log and the tests. `ignored` is a link, or a click that names no
// review. `opened` is the editor.
export type Pressed = Outcome['kind'] | 'ignored' | 'opened';
export async function outreachClick(slack: SlackCall, click: Click, deps: OutreachDeps = {}): Promise<Pressed> {
  if (click.actionId === OUTREACH_ACTION.edit) return openEditor(slack, click, deps);
  const act = PRESS[click.actionId];
  if (!act || typeof click.value !== 'string') return 'ignored';
  const http = deps.http ?? fetch;
  const where = (offer?: Offer): Where => ({ channelId: click.channelId, threadTs: offer?.place.threadTs ?? click.threadTs, userId: click.userId });
  // The review is redrawn where it is. Where that cannot be done, what it would show is said anew.
  const show = (message: SlackMessage, offer?: Offer) => redraw(slack, { ...where(offer), hook: click.responseUrl, messageTs: click.messageTs }, message, http);
  const settings = settingsOf(deps);
  const outcome = await actOnOffer(click.value, { act, userId: click.userId, teamId: click.teamId, channelId: click.channelId, click: click.triggerId }, { ...deps, claimed: (offer) => show(stateCard(offer), offer) });
  switch (outcome.kind) {
    case 'done':
    case 'unconfirmed':
    case 'state':
      await show(stateCard(outcome.offer), outcome.offer);
      break;
    case 'again':
      await show(offerCard(outcome.offer, settings, outcome.why), outcome.offer);
      break;
    case 'changed':
      await show(offerCard(outcome.offer, settings), outcome.offer);
      break;
    case 'signin': {
      // The review stays as it is, and the sign-in link comes beside it.
      await show(offerCard(outcome.offer, settings, 'Your Gmail has to be connected first. Nothing was written. Sign in, then press again.'), outcome.offer);
      const link = await signInFor(deps, outcome.offer.actor);
      await privately(slack, where(outcome.offer), link.ok ? signInCard(link.url) : noteCard(link.reason === 'not_configured' ? 'Gmail is not set up on this server.' : 'A sign-in link could not be made just now. Ask me to connect Gmail in a moment.'));
      break;
    }
    case 'closed':
      await show(noteCard(outcome.why));
      break;
    case 'editing':
      // The rep's own edit is being checked, or never came through. The review says which, and nothing was written.
      await show(reviewCard(outcome.offer, settings), outcome.offer);
      break;
    case 'not_yours':
      await privately(slack, where(), noteCard('That review is someone else’s, and only they can use it. Nothing was sent.'));
      break;
    case 'repeat':
      break;
  }
  return outcome.kind;
}

// ---------------------------------------------------------------- The editor, opened and submitted
const NOT_YOURS = 'That review is someone else’s, and only they can use it. Nothing was changed.';
// A press on Edit draft. Slack lets an editor open for about three seconds after the press, so this reads
// the review's record, which is one read of the store, and opens it: no provider and no model is asked
// before the editor is on screen. Opening it writes nothing anywhere. Once it is open, the review's
// record notes which editor is the current one and where the review's message is.
async function openEditor(slack: SlackCall, click: Click, deps: OutreachDeps): Promise<Pressed> {
  if (typeof click.value !== 'string' || !click.triggerId) return 'ignored';
  const http = deps.http ?? fetch;
  const spot: Spot = { channelId: click.channelId, threadTs: click.threadTs, userId: click.userId, hook: click.responseUrl, messageTs: click.messageTs };
  const opened = await openEdit(click.value, { userId: click.userId, teamId: click.teamId, channelId: click.channelId }, { now: deps.now });
  if (opened.kind === 'not_yours') {
    await privately(slack, spot, noteCard(NOT_YOURS));
    return 'not_yours';
  }
  if (opened.kind === 'closed') {
    await redraw(slack, spot, noteCard(opened.why), http);
    return 'closed';
  }
  if (opened.kind === 'state') {
    await redraw(slack, { ...spot, threadTs: opened.offer.place.threadTs ?? spot.threadTs }, stateCard(opened.offer), http);
    return 'state';
  }
  const view = opened.kind === 'checking' ? checkingView(opened.offer, opened.edit) : editorView(opened.offer, opened.edit, opened.text, opened.why);
  // Read as Slack's own answer, which names the view it opened.
  const result: SlackResult = await call(slack, 'views.open', { trigger_id: click.triggerId, view });
  if (!result.ok) {
    console.error('The editor did not open: ' + String(result.error ?? 'unknown').slice(0, 80));
    const again: Where = { channelId: click.channelId, threadTs: opened.offer.place.threadTs ?? click.threadTs, userId: click.userId };
    await privately(slack, again, noteCard(result.error === 'expired_trigger_id' ? 'Slack closed that press before the editor could open. Press Edit draft again.' : 'The editor could not be opened just now. Press Edit draft again.'));
    return 'ignored';
  }
  const viewId = (result.view as { id?: unknown } | undefined)?.id;
  await noteOpened(opened.offer.id, opened.edit, { view: typeof viewId === 'string' ? viewId : undefined, hook: click.responseUrl && hookAllowed(click.responseUrl) ? click.responseUrl : undefined, message: click.messageTs }).catch((error) => console.error('An opened editor was not recorded: ' + said(error)));
  return 'opened';
}

// What Slack is answered for a submission, which it waits about three seconds for, and the work that
// follows the answer. `response` is the body: null closes the editor, and anything else is Slack's own
// `response_action`. `after` runs once Slack has its answer, for as long as it takes.
export type ViewAnswer = { response: Record<string, unknown> | null; after?: () => Promise<unknown> };
// Starts the turn in which the outreach agent reviews a saved edit (agent/channels/slack.ts hands it in).
export type ReviewTurn = (ask: { domain: string; request: string; message: string }) => Promise<unknown>;
export type EditorDeps = OutreachDeps & EditDeps & { review?: ReviewTurn };
const update = (view: View) => ({ response_action: 'update', view });
const under = (block: string, text: string) => ({ response_action: 'errors', errors: { [block]: clip(text, 280) } });

// A submission of one of the editor's two views, as Slack signed it (lib/slack-view.ts). It is held to
// the review its view was opened from: the rep is the review's own, in the review's workspace, and the
// conversation is the one the review was shown in, read from the record and held to the conversations
// this server answers in. A submission that names no review or no workspace closes the editor and does
// nothing.
//
// The answer is decided with one read and at most one write of that record, so it is in time. A text
// with something wrong on its face stays in the editor, with the reason under its field. A text that is
// taken turns the editor into “Checking your changes”, and its check runs after the answer.
export async function editSubmitted(slack: SlackCall, submission: ViewSubmission, deps: EditorDeps = {}): Promise<ViewAnswer> {
  const meta = metaIn(submission.metadata);
  if (!meta || !submission.teamId) return { response: null };
  const allowed = deps.allowed ?? ((channelId: string) => channelAllowed(channelId, deps.env));
  // The checked text's one button. What it carries says which it is, and each is held to its own kind of
  // review: a discard to a LinkedIn note or message, and a save to an email.
  if (submission.callbackId === EDIT_VIEW.save) return meta.a === 'discard' ? discardSubmitted(slack, submission, meta, { ...deps, allowed }) : saveSubmitted(slack, submission, meta, { ...deps, allowed });
  if (submission.callbackId !== EDIT_VIEW.edit) return { response: null };
  const outcome = await submitEdit(meta.o, meta.e, { userId: submission.userId, teamId: submission.teamId }, { subject: submission.values[FIELD.subject], body: submission.values[FIELD.body] ?? '' }, { view: submission.viewId }, { now: deps.now, allowed });
  switch (outcome.kind) {
    case 'not_yours':
      return { response: update(noteView(NOT_YOURS)) };
    case 'closed':
      return { response: update(noteView(outcome.why)) };
    case 'state':
      return { response: update(noteView(stateCard(outcome.offer).text)) };
    case 'problems':
      // The first thing wrong with each field, under that field. The rep's text stays as they typed it.
      return { response: { response_action: 'errors', errors: Object.fromEntries([...outcome.problems].reverse().map((problem) => [FIELD[problem.field], clip(problem.text, 280)])) } };
    case 'busy':
      return { response: under(FIELD.body, 'Your earlier changes are still being checked. Close this and look at your review in the thread.') };
    case 'stale':
      return { response: under(FIELD.body, 'A newer editor was opened for this draft. Copy your text, close this one and use that one.') };
    case 'unchanged':
      return { response: update(reviewedView(outcome.offer, meta.e, true)) };
    case 'checking':
      return { response: update(checkingView(outcome.offer, meta.e)) };
    case 'taken': {
      const taken = outcome.offer;
      return { response: update(checkingView(taken, meta.e)), after: () => runCheck(slack, taken, deps) };
    }
    default:
      return { response: null };
  }
}
// The check of a text that was taken, after Slack has its answer. The review says the changes are being
// checked, which is now true. Then the save and the ask of Prose run. Where a rewrite waits for the
// outreach agent, its turn is started and the outcome is drawn when that turn ends (settleRevisions).
// Everything else ends here, and is drawn here.
async function runCheck(slack: SlackCall, taken: Offer, deps: EditorDeps) {
  await redraw(slack, spotOf(taken), reviewCard(taken, settingsOf(deps)), deps.http ?? fetch);
  let checked = await checkEdit(taken.id, { now: deps.now, prose: deps.prose });
  if (checked.kind === 'review') {
    const { ask } = checked;
    const started = deps.review
      ? await deps.review(ask).then(
          () => true,
          (error) => {
            console.error('The review of a rep’s edit could not be started: ' + said(error));
            return false;
          },
        )
      : false;
    if (started) return;
    checked = await reviewNotStarted(taken.id, ask);
  }
  if (checked.kind === 'gone' || checked.kind === 'review') return;
  await drawEdit(slack, checked.offer, deps);
}
// Draws how an edit stands, in the two places a rep may be looking: the editor, if it is still open, and
// the review in the thread, which is what remains. A closed editor refuses the update, which is the usual
// case and is not said.
export async function drawEdit(slack: SlackCall, offer: Offer, deps: OutreachDeps = {}) {
  const edit = editAsRead(offer.edit, deps.now?.());
  if (!edit) return;
  const closed = offer.state !== 'offered';
  if (edit.view) {
    const view = closed
      ? noteView(stateCard(offer).text)
      : edit.state === 'reviewed'
        ? reviewedView(offer, edit.id)
        : edit.state === 'checking'
          ? checkingView(offer, edit.id)
          : editorView(offer, edit.id, { ...(hasSubject(offer) ? { subject: edit.subject ?? offer.subject ?? '' } : {}), body: edit.body ?? offer.text }, edit.why);
    await call(slack, 'views.update', { view_id: edit.view, view });
  }
  // A review that a press closed was redrawn by that press.
  if (!closed) await redraw(slack, spotOf(offer), reviewCard(offer, settingsOf(deps), undefined, deps.now?.()), deps.http ?? fetch);
}
// The turns that reviewed saved edits have ended (agent/channels/outreach.ts). Each edit is settled from
// the record, whatever the turn said, and drawn. It runs outside any Slack request, so `slack` is the
// app's own client there.
export async function settleRevisions(slack: SlackCall, requests: readonly { kind?: string; offer?: string }[], deps: OutreachDeps = {}) {
  for (const request of requests) {
    if (request.kind !== 'revision' || !request.offer) continue;
    try {
      const checked = await finishEdit(request.offer, { now: deps.now });
      if (checked.kind !== 'gone' && checked.kind !== 'review') await drawEdit(slack, checked.offer, deps);
    } catch (error) {
      console.error('A rep’s edit was not settled: ' + said(error));
    }
  }
}
// The one button under the checked text of a LinkedIn note or message: Discard. The editor closes at
// once, and the review in the thread says “Discarded. Nothing was sent.” in its own place, as for a press
// on its own Discard, which is what this becomes: the same press, held to the review's rep, workspace
// and conversation in the same way (actOnOffer). It closes the review and does nothing else. No provider
// is asked anything, the saved version stays saved, and nothing here can save to Gmail, invite, message
// or comment: the one press it can make is named below.
//
// It is taken only where everything says it is this: the view carried the discard (editSubmitted), the
// review is of a LinkedIn note or message, and the review still shows the text and the version this view
// showed. Where the review has moved on, to another version or another edit, nothing is discarded and the
// review is drawn as it stands, with why. A submission that names any other review does nothing.
async function discardSubmitted(slack: SlackCall, submission: ViewSubmission, meta: EditMeta, deps: EditorDeps & { allowed: (channelId: string) => boolean }): Promise<ViewAnswer> {
  const offer = await readOffer(meta.o);
  if (!offer || offer.channel !== 'linkedin' || ((offer.kind ?? 'note') !== 'note' && offer.kind !== 'message') || !deps.allowed(offer.place.channelId)) return { response: null };
  const done = { response_action: 'clear' };
  const press: Click = {
    actionId: OUTREACH_ACTION.discard,
    value: offer.id,
    userId: submission.userId,
    teamId: submission.teamId,
    channelId: offer.place.channelId,
    threadTs: offer.place.threadTs,
    messageTs: offer.edit?.message,
    triggerId: 'view:' + (submission.triggerId ?? `${submission.viewId}:${submission.hash ?? ''}`),
    responseUrl: offer.edit?.hook,
  };
  const mine = offer.actor.userId === submission.userId && offer.actor.teamId === submission.teamId;
  if (mine && offer.state === 'offered' && (markOf(offer) !== meta.t || (offer.edit && offer.edit.id !== meta.e)))
    return { response: done, after: () => redraw(slack, spotOf(offer), reviewCard(offer, settingsOf(deps), 'The draft changed after that editor was opened, so nothing was discarded from it. This is the review as it stands.'), deps.http ?? fetch) };
  return { response: done, after: () => outreachClick(slack, press, deps) };
}
// The checked text's one button: save it to the rep's own Gmail drafts. The editor closes at once, and
// the review in the thread is where the outcome is said, as for a press on the review itself, which is
// what this becomes: the same press, held and written once in the same way (actOnOffer). Slack's id for
// the submission is the press's id, so a submission delivered twice saves once.
//
// It saves only what this view showed. Where the review has moved on, to another version or another
// edit, nothing is saved and the review is drawn as it stands, with why.
//
// Only an email's checked text has this button. The same view of a LinkedIn note or message has Discard
// in its place (discardSubmitted above), and a save that names one does nothing: an editor never writes
// to LinkedIn.
async function saveSubmitted(slack: SlackCall, submission: ViewSubmission, meta: EditMeta, deps: EditorDeps & { allowed: (channelId: string) => boolean }): Promise<ViewAnswer> {
  const offer = await readOffer(meta.o);
  if (!offer || offer.channel !== 'email' || !deps.allowed(offer.place.channelId)) return { response: null };
  const done = { response_action: 'clear' };
  const press: Click = {
    actionId: OUTREACH_ACTION.save,
    value: offer.id,
    userId: submission.userId,
    teamId: submission.teamId,
    channelId: offer.place.channelId,
    threadTs: offer.place.threadTs,
    messageTs: offer.edit?.message,
    triggerId: 'view:' + (submission.triggerId ?? `${submission.viewId}:${submission.hash ?? ''}`),
    responseUrl: offer.edit?.hook,
  };
  const mine = offer.actor.userId === submission.userId && offer.actor.teamId === submission.teamId;
  if (mine && offer.state === 'offered' && (markOf(offer) !== meta.t || (offer.edit && offer.edit.id !== meta.e)))
    return { response: done, after: () => redraw(slack, spotOf(offer), reviewCard(offer, settingsOf(deps), 'The draft changed after that editor was opened, so nothing was saved from it. This is the review as it stands.'), deps.http ?? fetch) };
  return { response: done, after: () => outreachClick(slack, press, deps) };
}

// ---------------------------------------------------------------- From the agent's turn
// Who a turn's Slack message came from and where, as Eve recorded it from the signed event. Never
// anything the model wrote.
function turnOf(auth: TurnAuth) {
  const attributes: Readonly<Record<string, unknown>> = auth?.authenticator === 'slack-webhook' ? (auth.attributes ?? {}) : {};
  const named = (name: string) => (typeof attributes[name] === 'string' && attributes[name] ? (attributes[name] as string) : undefined);
  const [channelId, threadTs, teamId, userId] = ['channel_id', 'thread_ts', 'team_id', 'user_id'].map(named);
  return channelId && teamId && userId ? { channelId, threadTs, actor: { teamId, userId } } : null;
}
// The person a signed Slack message came from. The channel and the tools read it the same way, so a
// grant a rep made from one is the grant found from the other.
export const turnActor = (auth: TurnAuth): Actor | null => turnOf(auth)?.actor ?? null;
// `posted` says something is in front of the rep. `silent` ends the turn with nothing more said, where
// what was posted is the whole answer: a review anywhere, and anything else in the rep's own direct
// conversation, where it stays. Otherwise `note` tells the agent what to say.
export type TurnResult = { posted: boolean; silent: boolean; note: string };
const NOT_FROM_SLACK = 'This turn did not come from a person’s message in Slack, so there is nobody to show anything to. Nothing was shown and nothing was sent.';
const NOT_HERE = 'This server does not answer in that conversation. Nothing was shown and nothing was sent.';

// What the agent is told where an email it was just handed by outreach could not be shown as its review:
// the rep still gets the email, as text, in the thread. Without this a rep with no mailbox connected yet
// would be told to sign in and be shown no draft at all.
const AS_TEXT = ' Give the rep the email in your reply instead, exactly as outreach returned it.';
// The same for a LinkedIn note or message it was just handed.
const AS_LINKEDIN_TEXT = ' Give the rep the LinkedIn text in your reply instead, exactly as outreach returned it.';
// What the agent is told where the review is shown and is not its whole answer (`more`). `held` is what
// the review holds, so that the agent repeats none of it.
const OWED = (held: string) =>
  `The review is in front of the rep, where only they see it: ${held}. Nothing has been sent. Go on now with only what the rep is still owed. Another draft they asked for in this message, an email or a LinkedIn note or message, is handed over the same way: call review_outreach again for it, with the same draft id. What outreach said they must be told is one sentence in your reply. Give none of the text a review shows, say nothing about a review, and never say that anything was sent or saved.`;
// `draft` is the version outreach returned in this same turn, which makes the review the way that email,
// note or message is handed to the rep. `more` is the agent's word that it still owes the rep something
// the review does not show. Neither is text: one names a saved version, and the other is yes or no.
export type ReviewAsk = Ask & { more?: boolean };

// Shows the rep who asked a review of the latest saved draft for the thread's account. It takes the
// account, the channel and at most a person's key and a version's id: the text, the recipient and the
// sender are read from the records. It writes to no provider.
//
// It is also how a rep is handed an email they asked the agent to draft. The agent passes the version
// outreach returned in that turn (`ask.draft`), and the review is made of that version or not at all
// (prepareOffer), so what the rep is shown is the email this turn wrote, for the person it was written
// to, and never a draft another thread saved in the meantime. The review is bound to that version from
// the moment it is made: every press on it is held to it.
//
// A LinkedIn note or message they asked for is handed over the same way, as the kind the agent was asked
// for: `kind` is “note” or “message”, and nothing here changes one into the other.
export async function reviewFromTurn(slack: SlackCall, auth: TurnAuth, ask: ReviewAsk, deps: OutreachDeps = {}): Promise<TurnResult> {
  const no = (note: string): TurnResult => ({ posted: false, silent: false, note });
  const turn = turnOf(auth);
  if (!turn?.threadTs) return no(NOT_FROM_SLACK);
  if (!channelAllowed(turn.channelId)) return no(NOT_HERE);
  const bound = await threadAccount(turn.channelId, turn.threadTs);
  if (!bound) return no('This thread has no account, so there is no draft to review here. Nothing was shown and nothing was sent.');
  if (bound.domain !== ask.domain) return no(`This thread belongs to ${bound.domain}, and a review is shown only for the thread’s own account. Nothing was shown and nothing was sent.`);
  const where: Where = { channelId: turn.channelId, threadTs: turn.threadTs, userId: turn.actor.userId };
  const { more, ...asked } = ask;
  // What outreach returned in this turn, where the sender is what stands in the way: an email, or a
  // LinkedIn note or message. A comment and an invitation with no note are never handed over this way.
  const words = asked.channel === 'email' ? 'email' : (asked.kind ?? 'note') === 'note' || asked.kind === 'message' ? 'linkedin' : null;
  const handed = !asked.draft || !words ? '' : words === 'email' ? AS_TEXT : AS_LINKEDIN_TEXT;
  const prepared = await prepareOffer(asked, turn.actor, { channelId: turn.channelId, threadTs: turn.threadTs }, deps);
  if (prepared.ok) {
    if (!(await privately(slack, where, offerCard(prepared.offer, settingsOf(deps))))) return no('Slack did not take the review, so the rep was shown nothing. Nothing was sent. Say so in one sentence and ask them to try again.' + handed);
    // The agent still owes the rep something the review does not show, so the turn goes on for that and
    // for nothing else. What it says is about the draft, which stays true whatever becomes of the review.
    if (more && words)
      return { posted: true, silent: false, note: OWED(words === 'email' ? 'the email’s subject and text, with the controls to edit it, save it to their Gmail drafts or send it' : 'the LinkedIn text, with the controls to edit it or discard it') };
    // The review is the whole answer, in a channel as in a direct conversation: the turn ends here and
    // nothing is said of it in the thread. The review is redrawn in place as it ends, so it is the one
    // thing that says how this stands. The note is for a later turn, which is told no more than this.
    return { posted: true, silent: true, note: 'The review is in front of the rep, where only they see it, and it is the whole answer. Nothing has been sent: only the rep’s own press on the review sends, and you are not told whether they pressed, so never say that anything was sent.' };
  }
  if (prepared.channel === 'email' && prepared.reason === 'not_connected') {
    const link = await signInFor(deps, turn.actor);
    if (link.ok && (await privately(slack, where, signInCard(link.url))))
      return { posted: true, silent: false, note: 'The rep’s Gmail is not connected yet. A sign-in link is in front of them, in a message only they can see. ' + (handed ? 'Tell them in one sentence that signing in lets them review, edit and save the email from here. Nothing was sent.' + handed : 'Tell them in one sentence to sign in and then ask again. Nothing was sent.') };
    return no('The rep’s Gmail is not connected, and a sign-in link could not be shown just now. Tell them in one sentence to ask you to connect Gmail in a moment. Nothing was sent.' + handed);
  }
  // Which mailbox was refused is the rep's to know and nobody else's.
  if (prepared.reason === 'not_allowed' && prepared.address) await privately(slack, where, noteCard(`You are signed in to Gmail as ${prepared.address}, which is not a mailbox this server sends from. Ask me to reconnect Gmail to sign in with another.`));
  // The email itself is sound where only the sender or the address stands in the way. Where the version
  // is no longer the latest one, or names nobody on the record, its text is not handed on.
  const sound = prepared.reason !== 'no_draft' && prepared.reason !== 'no_person';
  return no(prepared.note + ' Nothing was sent. Tell the rep in one sentence.' + (sound ? handed : ''));
}

// ---------------------------------------------------------------- After research the rep asked drafts with
// The rep pressed “Research and draft outreach” on the card. That press was the ask, so when the run has
// closed the review is put in front of them without their asking again, where the card is and where only
// they see it. It is the review a turn would show (reviewFromTurn), made the same way from the same
// records, for the rep whose signed click started the run: this writes to no provider, and only that
// rep's press on the review sends.
//
// It is the review of the version that run's own turn saved, named by its id as a turn names the version
// it was just handed (draftOfRun and `draft` in lib/outreach-delivery.ts), for the person that version is
// to. It is never the account's newest draft: another thread drafting for the same account at the same
// moment, for the same person or another, changes nothing about which version this is. So the review is
// bound to that version from the moment it is made, every press on it is held to it, and Edit draft
// opens on it. A run that saved no draft shows none, however many older ones the account holds. Where
// another request has saved a newer version for that person since, no review is made of either, as for
// a turn, and the rep is told so. `channel` is the one thing the rep asked to be drafted, where their
// words named only one: the review is then of that, and otherwise of the email where one can go.
//
// `kind` is which of the two the rep asked for on LinkedIn, where their words said: a connection note or
// a message. A LinkedIn review shown here is then of that one, however they stand to the person, and a
// message they asked for is never shown as a note. Where their words said neither, it is the one that
// can go as the two stand (`either` on Ask in lib/outreach-delivery.ts).
//
// Where there is no review to show, the rep is told why in one private line, and can ask in the thread
// once that is settled.
export type AfterResearch = { outcome: 'shown'; offer: string } | { outcome: 'signin' | 'none' | 'undelivered' };
export async function reviewAfterResearch(slack: SlackCall, ask: { domain: string; runId: string; channel?: Channel; kind?: 'note' | 'message' }, actor: Actor, place: Offer['place'], deps: OutreachDeps = {}): Promise<AfterResearch> {
  if (!channelAllowed(place.channelId)) return { outcome: 'undelivered' };
  const where: Where = { channelId: place.channelId, threadTs: place.threadTs, userId: actor.userId };
  const told = async (message: SlackMessage, outcome: 'signin' | 'none'): Promise<AfterResearch> => ({ outcome: (await privately(slack, where, message)) ? outcome : 'undelivered' });
  const saved = await draftOfRun(ask.domain, ask.runId);
  if (!saved) return told(noteCard(`Research for ${ask.domain} finished with no draft to review. Ask me here for one.`), 'none');
  if (!saved.latest) return told(noteCard(`A newer draft for ${saved.name} has been saved since this research wrote one, by another request, so no review is shown of either. Ask me here for the review of the one you want.`), 'none');
  const version = { domain: ask.domain, person: saved.person, draft: saved.id };
  const shownIn = { channelId: place.channelId, ...(place.threadTs ? { threadTs: place.threadTs } : {}) };
  const prepared =
    ask.channel === 'email'
      ? await prepareOffer({ ...version, channel: 'email' }, actor, shownIn, deps)
      : ask.channel === 'linkedin'
        ? await prepareOffer({ ...version, channel: 'linkedin', kind: ask.kind ?? 'either' }, actor, shownIn, deps)
        : await prepareFirst({ ...version, ...(ask.kind ? { kind: ask.kind } : {}) }, actor, shownIn, deps);
  if (prepared.ok) return (await privately(slack, where, offerCard(prepared.offer, settingsOf(deps)))) ? { outcome: 'shown', offer: prepared.offer.id } : { outcome: 'undelivered' };
  if (prepared.reason === 'no_draft' || prepared.reason === 'no_person') return told(noteCard(`Research for ${ask.domain} finished with no draft to review. Ask me here for one.`), 'none');
  if (prepared.channel === 'email' && prepared.reason === 'not_connected') {
    const link = await signInFor(deps, actor);
    const lead = `The draft for ${ask.domain} is ready. Connect Gmail, then ask me here to send it.`;
    if (link.ok) return told({ text: lead, blocks: [section(esc(lead)), ...signInCard(link.url).blocks.slice(1)] }, 'signin');
  }
  return told(noteCard(`The draft for ${ask.domain} is ready, and there is no review to show yet. ${whyNoReview(prepared)} Ask me here to send it once that is settled.`), 'none');
}
// One look at an ask a rep made in Slack, once its run may have closed. It shows the review at most once:
// the ask is taken in one step with the check that it still waits, so a step that runs twice shows one
// review between its runs. A run that is still open is left waiting. One that failed, was stopped or was
// replaced has no drafts, and its card already says how it ended.
export async function showReviewFor(slack: SlackCall, domain: string, runId: string, deps: OutreachDeps = {}): Promise<Intent['state'] | 'skipped'> {
  const intent = await intentOf(domain, runId);
  if (!intent || intent.origin !== 'slack' || intent.state !== 'waiting') return 'skipped';
  const run = (await readAccount(domain))?.run;
  if (run?.id === runId && (run.status === 'running' || run.status === 'queued')) return 'waiting';
  if (!run || run.id !== runId || run.status !== 'completed') return (await moveIntent(domain, runId, ['waiting'], 'ended')) ? 'ended' : 'skipped';
  if (!(await moveIntent(domain, runId, ['waiting'], 'showing'))) return 'skipped';
  const shown = await reviewAfterResearch(slack, { domain, runId, ...(intent.channel ? { channel: intent.channel } : {}), ...(intent.kind ? { kind: intent.kind } : {}) }, intent.rep, intent.place, deps).catch((error): AfterResearch => {
    console.error('The review after research could not be shown: ' + said(error));
    return { outcome: 'undelivered' };
  });
  const state: Intent['state'] = shown.outcome === 'shown' ? 'shown' : shown.outcome === 'undelivered' ? 'ended' : 'none';
  await moveIntent(domain, runId, ['showing'], state, shown.outcome === 'shown' ? shown.offer : undefined);
  return state;
}

// ---------------------------------------------------------------- How the rep stands to a person on LinkedIn
const STANDS = {
  connected: 'connected',
  pending: 'not connected yet: your invitation is waiting for their answer',
  not_connected: 'not connected',
  self: 'this is your own profile',
  unknown: 'LinkedIn did not say whether you are connected',
} as const;
// What the rep's own LinkedIn account holds about one person: whether the two are connected, and the last
// messages between them. The messages are the rep's own, so this is drawn for that rep and nobody else.
export function relationshipCard(to: { name: string; title?: string; address: string }, from: string, member: Member, conversation: Conversation): SlackMessage {
  const name = shown(to.name, 80);
  const lines = conversation.messages.map((message) => `${message.mine ? 'You' : clip(to.name, 80)}${shownDate(message.at.slice(0, 10)) ? ', ' + shownDate(message.at.slice(0, 10)) : ''}: ${clip(message.text, 400)}`);
  const none = conversation.state === 'unclear' ? 'LinkedIn holds more than one conversation with them, so none is shown here.' : 'No messages between you on LinkedIn.';
  return {
    text: `LinkedIn: ${clip(to.name, 80)}, ${STANDS[member.relation]}`,
    blocks: [
      section([`*LinkedIn  ·  ${name}*${to.title ? '  ·  ' + shown(to.title, 100) : ''}  ·  ${linked(to.address, 'profile')}`, `As ${esc(from)}: ${STANDS[member.relation]}.`, lines.length ? '*Last messages*' : none].join('\n')),
      ...(lines.length ? [verbatim(lines.join('\n\n'))] : []),
    ],
  };
}
// Shows the rep who asked how their own LinkedIn account stands to one person of the thread's account:
// connected or not, an invitation waiting, and the last messages between them. It reads, as that rep's
// account, and writes nothing. The agent is told whether they are connected and no more: what the two
// have written to each other is the rep's, and stays in the message only they can see.
export async function relationshipFromTurn(slack: SlackCall, auth: TurnAuth, ask: { domain: string; person?: string }, deps: OutreachDeps = {}): Promise<TurnResult> {
  const no = (note: string): TurnResult => ({ posted: false, silent: false, note });
  const turn = turnOf(auth);
  if (!turn?.threadTs) return no(NOT_FROM_SLACK);
  if (!channelAllowed(turn.channelId)) return no(NOT_HERE);
  const bound = await threadAccount(turn.channelId, turn.threadTs);
  if (!bound || bound.domain !== ask.domain) return no(bound ? `This thread belongs to ${bound.domain}, and only its own account is read here. Nothing was read.` : 'This thread has no account, so there is nobody to look up here. Nothing was read.');
  const who = await outreachContact(ask.domain, ask.person);
  if (!who.ready) return no(who.note + ' Nothing was read.');
  const slug = settingsOf(deps).sandbox.linkedin ?? linkedinSlug(who.to.linkedinUrl);
  if (!slug) return no(`No LinkedIn profile is on file for ${who.to.name}, so there is nothing to read. Say so in one sentence.`);
  const seat = deps.seat ? await deps.seat(turn.actor) : await linkedinSeat(turn.actor, accountsOf(deps));
  if (!seat.ok) {
    if (seat.reason === 'error') console.error('The LinkedIn account could not be confirmed: ' + (seat.detail ?? ''));
    return no((seat.reason === 'not_configured' ? 'LinkedIn is not set up on this server.' : seat.reason === 'not_connected' ? 'No LinkedIn account is connected for this rep on this server.' : 'The rep’s LinkedIn account could not be confirmed just now.') + ' Nothing was read. Say so in one sentence.');
  }
  let read: Conversation & { member: Member };
  try {
    read = await seat.client.conversation(seat.accountId, slug);
  } catch (error) {
    console.error('LinkedIn could not be read for a rep: ' + said(error));
    return no('LinkedIn could not be read as the rep’s account just now. Say so in one sentence, and that they can ask again.');
  }
  const where: Where = { channelId: turn.channelId, threadTs: turn.threadTs, userId: turn.actor.userId };
  const { member, ...conversation } = read;
  if (!(await privately(slack, where, relationshipCard({ name: who.to.name, title: who.to.title, address: profileUrl(slug) }, seat.name, member, conversation)))) return no('Slack did not take the message, so the rep was shown nothing. Say so in one sentence.');
  const stands = member.relation === 'connected' ? `The rep is connected with ${who.to.name} on LinkedIn.` : member.relation === 'pending' ? `The rep is not connected with ${who.to.name} yet: an invitation from the rep is waiting for an answer.` : member.relation === 'not_connected' ? `The rep is not connected with ${who.to.name} on LinkedIn.` : `LinkedIn did not say whether the rep is connected with ${who.to.name}.`;
  if (isDirect(turn.channelId)) return { posted: true, silent: true, note: stands + ' It is posted, and it is the whole answer.' };
  return { posted: true, silent: false, note: `${stands} That, and anything the two have written to each other, is in front of the rep in a message only they can see. Say whether they are connected in one short sentence and point to that message. You were not shown their messages: never describe, quote or guess at them.` };
}

// ---------------------------------------------------------------- Connections
// `web` is the web app: the rep's own browser, made theirs by a link only they are shown.
export type Service = 'gmail' | 'linkedin' | 'web';
// A message that asks for a connection and for nothing else: “connect gmail”, “reconnect my Google
// account”, “connect LinkedIn”, “connect web”. Such a message is answered with no model, wherever the app
// answers. Anything longer is the agent's to read.
export function connectAsk(text: string): { service: Service; again: boolean } | null {
  const words = text.replace(/<[^<>]*>/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const match = /^(?:please )?(re-?)?connect (?:my |to my |to )?(gmail|google|google account|google mail|e-?mail|linkedin|web|the web|web app|the web app|browser)(?: account)?(?: please)?[.!]?$/.exec(words);
  return match ? { service: match[2] === 'linkedin' ? 'linkedin' : /web|browser/.test(match[2]) ? 'web' : 'gmail', again: Boolean(match[1]) } : null;
}
// Tells one rep, and only them, how their own Gmail or LinkedIn stands here, with a sign-in link where
// that is what is missing. `again` gives a new Gmail sign-in whatever is connected now, for a rep who
// wants another mailbox. It reads who the account is and writes nothing.
//
// For the web app it shows that rep a link that makes one browser theirs. It is a new link each time it
// is asked for, since one works once and for ten minutes.
export async function showConnection(slack: SlackCall, where: Where, actor: Actor, service: Service, again = false, deps: OutreachDeps = {}): Promise<boolean> {
  const tell = (text: string) => privately(slack, where, noteCard(text));
  if (service === 'web') {
    try {
      const link = await (deps.webLink ? deps.webLink(actor) : createLink(actor));
      return privately(slack, where, webLinkCard(webLinkUrl(link.code, deps.env)));
    } catch (error) {
      console.error('A link to the web app could not be made: ' + said(error));
      return tell('A link to the web app could not be made just now. Ask again in a moment.');
    }
  }
  if (service === 'linkedin') {
    const seat = deps.seat ? await deps.seat(actor) : await linkedinSeat(actor, accountsOf(deps));
    if (seat.ok) return tell(`LinkedIn is connected as ${seat.name}.${settingsOf(deps).sendLinkedin ? '' : ' Sending on LinkedIn is not switched on here yet.'}`);
    if (seat.reason === 'error') console.error('The LinkedIn account could not be confirmed: ' + (seat.detail ?? ''));
    return tell(seat.reason === 'not_configured' ? 'LinkedIn is not set up on this server.' : seat.reason === 'not_connected' ? 'No LinkedIn account is connected for you here. It is set up for each person by whoever runs this app.' : 'Your LinkedIn account could not be confirmed just now.');
  }
  let lead = '';
  if (!again) {
    const mailbox = deps.mailbox ? await deps.mailbox(actor) : await mailboxOf(actor, {}, accountsOf(deps));
    if (mailbox.ok) return tell(`Gmail is connected as ${mailbox.address}. To use another mailbox, ask me to reconnect Gmail.`);
    if (mailbox.reason === 'not_configured') return tell('Gmail is not set up on this server.');
    if (mailbox.reason === 'error') return tell('Gmail could not be reached just now. Ask again in a moment.');
    if (mailbox.reason === 'not_allowed') lead = `You are signed in as ${mailbox.address ?? 'a mailbox'} that this server does not send from. `;
  }
  const link = await signInFor(deps, actor);
  if (!link.ok) return tell(link.reason === 'not_configured' ? 'Gmail is not set up on this server.' : 'A sign-in link could not be made just now. Ask again in a moment.');
  const card = signInCard(link.url);
  return privately(slack, where, lead ? { text: card.text, blocks: [section(esc(lead.trim())), ...card.blocks] } : card);
}
// The same, for a rep who asked the agent in a thread.
export async function connectFromTurn(slack: SlackCall, auth: TurnAuth, service: Service, again = false, deps: OutreachDeps = {}): Promise<TurnResult> {
  const turn = turnOf(auth);
  if (!turn) return { posted: false, silent: false, note: NOT_FROM_SLACK };
  if (!channelAllowed(turn.channelId)) return { posted: false, silent: false, note: NOT_HERE };
  const posted = await showConnection(slack, { channelId: turn.channelId, threadTs: turn.threadTs, userId: turn.actor.userId }, turn.actor, service, again, deps);
  if (!posted) return { posted: false, silent: false, note: 'Slack did not take the message, so the rep was shown nothing. Say so in one sentence.' };
  if (isDirect(turn.channelId)) return { posted: true, silent: true, note: 'It is posted. It is the whole answer.' };
  if (service === 'web') return { posted: true, silent: false, note: 'A link that opens the web app as the rep is in front of them, in a message only they can see. Say that in one short sentence and nothing else. You were given no link to repeat.' };
  return { posted: true, silent: false, note: `How the rep’s ${service === 'gmail' ? 'Gmail' : 'LinkedIn'} stands here is in front of them, in a message only they can see, with a sign-in link if one is needed. Say that in one short sentence and nothing else.` };
}
