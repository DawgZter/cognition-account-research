// Outreach in Slack: the private review of what a rep asked to send, and the rep's own press that sends it.
//
// A rep asks in an account's thread for the email or the LinkedIn note to go out, to connect with someone
// on LinkedIn with no note, or for the saved copy to go as a comment under that person's post. The agent
// can do one thing about that: ask for the rep to be shown a review (reviewFromTurn,
// agent/tools/review_outreach.ts). The review is made from the saved records (lib/outreach-delivery.ts),
// so the agent passes no text and no address, and it is shown to the rep who asked and to nobody else:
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
import type { Http } from './gmail.ts';
import { outreachContact } from './outreach.ts';
import { gmailSignIn, linkedinSeat, mailboxOf, type AccountDeps, type Actor } from './outreach-accounts.ts';
import { actOnOffer, prepareOffer, settingsOf, type Act, type Ask, type DeliveryDeps, type Offer, type Outcome } from './outreach-delivery.ts';
import { channelAllowed, threadAccount, type SlackCall } from './slack-account.ts';
import type { TurnAuth } from './slack-ambient.ts';
import { mockPort } from './slack-api.ts';
import { shownDate, type Block, type SlackMessage } from './slack-report.ts';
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
  // A link: to sign in, or to Gmail. Slack reports the click and there is nothing to do with it.
  link: 'outreach_link',
} as const;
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

export type OutreachDeps = DeliveryDeps & { http?: Http; signIn?: (actor: Actor) => ReturnType<typeof gmailSignIn>; accounts?: AccountDeps };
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
  // The saved note. It goes as an invitation to someone the rep is not connected with and as a message
  // to someone they are, so the review offers the one that can go. Where LinkedIn did not say, both.
  const connected = offer.relation === 'connected';
  const apart = offer.relation === 'not_connected';
  const invite = button(OUTREACH_ACTION.invite, offer.id, 'Send invite', { style: 'primary', ...confirming('Send this invite?', `An invitation to connect, with this note, from ${sender} to ${offer.to.name}.`, 'Send invite') });
  const message = button(OUTREACH_ACTION.message, offer.id, connected ? 'Send message' : 'Send as message', { ...(connected ? { style: 'primary' } : {}), ...confirming('Send this message?', `A message from ${sender} to ${offer.to.name}.${connected ? '' : ' It goes only if you are already connected.'}`, 'Send message') });
  return {
    text: `Review: LinkedIn ${connected ? 'message' : 'note'} to ${clip(offer.to.name, 80)}`,
    blocks: [
      section([`*LinkedIn ${connected ? 'message' : 'note'} to ${who}*  ·  ${profile}`, `From ${esc(offer.from.name)}${connected ? ', who is connected with them' : apart ? ', who is not connected with them yet' : ''}`, ...sandbox].join('\n')),
      ...warning,
      verbatim(offer.text),
      controls(...(connected ? [message] : apart ? [invite] : [invite, message])),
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

// ---------------------------------------------------------------- A press
// A click on a review, as Slack signed it.
export type Click = { actionId: string; value?: string; userId: string; teamId?: string; channelId: string; threadTs?: string; messageTs?: string; triggerId?: string; responseUrl?: string };
// What the press came to, for the log and the tests. `ignored` is a link, or a click that names no review.
export async function outreachClick(slack: SlackCall, click: Click, deps: OutreachDeps = {}): Promise<Outcome['kind'] | 'ignored'> {
  const act = PRESS[click.actionId];
  if (!act || typeof click.value !== 'string') return 'ignored';
  const http = deps.http ?? fetch;
  const where = (offer?: Offer): Where => ({ channelId: click.channelId, threadTs: offer?.place.threadTs ?? click.threadTs, userId: click.userId });
  // The review is redrawn where it is. Where that cannot be done, what it would show is said anew.
  const show = async (message: SlackMessage, offer?: Offer) => {
    if (await throughHook(click.responseUrl, { replace_original: true, text: message.text, blocks: message.blocks }, http)) return true;
    if (isDirect(click.channelId) && click.messageTs && (await call(slack, 'chat.update', { channel: click.channelId, ts: click.messageTs, text: message.text, blocks: message.blocks })).ok) return true;
    return privately(slack, where(offer), message);
  };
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
    case 'not_yours':
      await privately(slack, where(), noteCard('That review is someone else’s, and only they can use it. Nothing was sent.'));
      break;
    case 'repeat':
      break;
  }
  return outcome.kind;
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

// Shows the rep who asked a review of the latest saved draft for the thread's account. It takes the
// account, the channel and at most a person's key: the text, the recipient and the sender are read from
// the records. It writes to no provider.
export async function reviewFromTurn(slack: SlackCall, auth: TurnAuth, ask: Ask, deps: OutreachDeps = {}): Promise<TurnResult> {
  const no = (note: string): TurnResult => ({ posted: false, silent: false, note });
  const turn = turnOf(auth);
  if (!turn?.threadTs) return no(NOT_FROM_SLACK);
  if (!channelAllowed(turn.channelId)) return no(NOT_HERE);
  const bound = await threadAccount(turn.channelId, turn.threadTs);
  if (!bound) return no('This thread has no account, so there is no draft to review here. Nothing was shown and nothing was sent.');
  if (bound.domain !== ask.domain) return no(`This thread belongs to ${bound.domain}, and a review is shown only for the thread’s own account. Nothing was shown and nothing was sent.`);
  const where: Where = { channelId: turn.channelId, threadTs: turn.threadTs, userId: turn.actor.userId };
  const prepared = await prepareOffer(ask, turn.actor, { channelId: turn.channelId, threadTs: turn.threadTs }, deps);
  if (prepared.ok) {
    if (!(await privately(slack, where, offerCard(prepared.offer, settingsOf(deps))))) return no('Slack did not take the review, so the rep was shown nothing. Nothing was sent. Say so in one sentence and ask them to try again.');
    // The review is the whole answer, in a channel as in a direct conversation: the turn ends here and
    // nothing is said of it in the thread. The review is redrawn in place as it ends, so it is the one
    // thing that says how this stands. The note is for a later turn, which is told no more than this.
    return { posted: true, silent: true, note: 'The review is in front of the rep, where only they see it, and it is the whole answer. Nothing has been sent: only the rep’s own press on the review sends, and you are not told whether they pressed, so never say that anything was sent.' };
  }
  if (prepared.channel === 'email' && prepared.reason === 'not_connected') {
    const link = await signInFor(deps, turn.actor);
    if (link.ok && (await privately(slack, where, signInCard(link.url)))) return { posted: true, silent: false, note: 'The rep’s Gmail is not connected yet. A sign-in link is in front of them, in a message only they can see. Tell them in one sentence to sign in and then ask again. Nothing was sent.' };
    return no('The rep’s Gmail is not connected, and a sign-in link could not be shown just now. Tell them in one sentence to ask you to connect Gmail in a moment. Nothing was sent.');
  }
  // Which mailbox was refused is the rep's to know and nobody else's.
  if (prepared.reason === 'not_allowed' && prepared.address) await privately(slack, where, noteCard(`You are signed in to Gmail as ${prepared.address}, which is not a mailbox this server sends from. Ask me to reconnect Gmail to sign in with another.`));
  return no(prepared.note + ' Nothing was sent. Tell the rep in one sentence.');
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
export type Service = 'gmail' | 'linkedin';
// A message that asks for a connection and for nothing else: “connect gmail”, “reconnect my Google
// account”, “connect LinkedIn”. Such a message is answered with no model, wherever the app answers.
// Anything longer is the agent's to read.
export function connectAsk(text: string): { service: Service; again: boolean } | null {
  const words = text.replace(/<[^<>]*>/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const match = /^(?:please )?(re-?)?connect (?:my |to my |to )?(gmail|google|google account|google mail|e-?mail|linkedin)(?: account)?(?: please)?[.!]?$/.exec(words);
  return match ? { service: match[2] === 'linkedin' ? 'linkedin' : 'gmail', again: Boolean(match[1]) } : null;
}
// Tells one rep, and only them, how their own Gmail or LinkedIn stands here, with a sign-in link where
// that is what is missing. `again` gives a new Gmail sign-in whatever is connected now, for a rep who
// wants another mailbox. It reads who the account is and writes nothing.
export async function showConnection(slack: SlackCall, where: Where, actor: Actor, service: Service, again = false, deps: OutreachDeps = {}): Promise<boolean> {
  const tell = (text: string) => privately(slack, where, noteCard(text));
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
  return { posted: true, silent: false, note: `How the rep’s ${service === 'gmail' ? 'Gmail' : 'LinkedIn'} stands here is in front of them, in a message only they can see, with a sign-in link if one is needed. Say that in one short sentence and nothing else.` };
}
