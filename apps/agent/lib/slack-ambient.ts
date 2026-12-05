// Hearing a message that mentions nobody.
//
// Slack sends the app every message in a channel it has joined: a message in the channel itself, and a
// reply in any thread. Most are people talking to each other. Some are put to the agent without a tag, as
// one would ask a colleague: a question about the account in its thread, or "research ramp.com" in the
// channel. Who a message is for is the agent's own call, as it is for the Adapt GTM agent this follows:
//
//   1. What can be told without reading is told here (`overheard`). An app wrote it, or it mentions
//      someone: a mention of a colleague, a group or everyone is talk between people, and a mention of the
//      app is delivered as a mention too and answered as one. Those get no turn.
//   2. Everything else a person wrote goes to the agent as a quiet turn: no status in the thread, and the
//      text below with it. The agent decides before it calls any tool. Not for it, or not clear, and it
//      ends the turn with no_reply, so the thread shows nothing at all.
//   3. A message that clearly asks for a company gets the account's card, posted by the one tool this
//      path adds (`openCardFromTurn`, agent/tools/open_account_card.ts). The card is the one a mention
//      opens: the same record of the thread, the same offer, the same button. The tool researches
//      nothing. Research starts when a rep presses the button on the card, and only then.
//   4. A company asked for by name alone is searched for, offered and opened once the rep picks it
//      (`FIND_COMPANY`). A mention and a direct message carry that same text, and the same tool opens
//      the card for them.
//   5. A rep who asked for a draft to someone at a company, before the thread had that company's
//      account, is not made to ask twice (`CARRIED_DRAFT`). Their pick carries the request, once. For an
//      account with saved research the turn that took the pick goes on and writes the draft, as any
//      request in that account's thread is written. For a company with no research to draft from, the
//      card is the one answer: it says the research comes first and offers research and that draft as
//      one button, and the rep who presses it is shown the review of the draft when the run has closed,
//      as for research and drafts asked together (lib/slack-account.ts and lib/slack-review.ts). Their
//      own words go with that run as the direction for the draft. Only while a run someone else started
//      is still filling the record, when the card has no button to offer, is the request kept with the
//      thread under a message that offers it as a button, and that rep's own press, once research has
//      finished, starts the turn that writes it (`pressDraft`). Whichever way, an email is handed to the
//      rep as its private review, of that exact version, and not as text (lib/slack-outreach.ts): the
//      agent is told so in so many words, since the turn a pick started carries none of an account
//      thread's guidance. Nothing here sends anything, and a pick or a press of this kind is never a
//      request to send.
//
// A server with no model cannot judge who a message is for, so there it hears nothing
// (agent/channels/slack.ts).
//
// The text here is authored and holds nothing a person wrote. A message's own words reach the model only
// as the message.
import { outreachReadback } from './outreach.ts';
import { channelAllowed, draftable, holdDraft, openAccount, readThread, researchFirst, standingAsk, takeDraft, threadAccount, threadKey, type Ask, type SlackCall, type Thread } from './slack-account.ts';
import { accountUrl, type Block, type SlackMessage } from './slack-report.ts';
import { now, readAccount, type Account } from './store.ts';

// ---------------------------------------------------------------- What can be told without reading
export type Unmentioned = { channelId: string; threadTs: string; ts: string; text: string; byPerson: boolean };
// `thread` is the account the message's thread already has, when it has one.
export type Heard = { hear: true; thread: Thread | null } | { hear: false; reason: 'not a person' | 'addressed' };
const ADDRESSED = /<@[a-z0-9]+|<!(?:here|channel|everyone|subteam)\b/i;
export async function overheard(message: Unmentioned): Promise<Heard> {
  if (!message.byPerson) return { hear: false, reason: 'not a person' };
  if (ADDRESSED.test(message.text)) return { hear: false, reason: 'addressed' };
  return { hear: true, thread: await threadAccount(message.channelId, message.threadTs || message.ts) };
}

// ---------------------------------------------------------------- What the agent is told
// First in the guidance of every message that mentions nobody. Unclear is treated as not for the agent:
// an answer nobody asked for in a shared channel costs more than a question asked again with a tag.
export const UNMENTIONED = [
  'This Slack message reached you without a mention. People in this channel also talk to each other, including in threads you have answered in.',
  'Before you call any tool or write anything, decide from the message and from what you have seen of this conversation whether it is meant for you.',
  'It is meant for you only when that is clear: a request, a question, a correction or an answer put to the agent about a company’s account, its people, its findings or its drafts, including a short reply that only makes sense as an answer to you, such as “yes”, “the first one” or “no, the other one” after you asked which company they mean.',
  'It is not meant for you when it is talk between people: a question or an instruction to a colleague, talk about you in the third person, thanks, an acknowledgement, an aside or chatter. A name without a mention still names a person. Being in a thread you answered in, or being about a company, does not make a message yours.',
  'If it is not meant for you, or you cannot tell, take no action because of it: no tool, no search, no delegation and no text. If you were in the middle of work in this conversation, carry on with that work as before. Otherwise call no_reply and do nothing else.',
  'If it is clearly meant for you, handle it as the rest of this guidance describes.',
].join(' ');
// The rep asked for research and outreach drafts together. One text for every way a card is opened from
// a turn, because the ask is often made before the company is settled: “research Acme and draft outreach”,
// then the agent's question, then “the first one”. The pick carries none of it, so the agent hands the ask
// to the card with the domain. It starts nothing. The card then offers one button for both, beside the one
// for research alone, and what a rep presses is what runs (confirmResearch in lib/slack-account.ts).
//
// It is a different ask from a draft to someone at a company with nothing said of research, which
// CARRIED_DRAFT below carries with `then`. The text says which is which, and the tool answers each ask one
// way whatever it is handed (carryFor below).
export const DRAFTS_WITH_CARD =
  'Give open_account_card `outreach: true` when the rep asked for research and for outreach drafts together, in this message or in an earlier one of this conversation, such as “research Acme and draft outreach” said before you asked which company they meant. The ask holds through your question and their pick, so never ask for it again. Leave `outreach` out when they asked for research alone, and when they asked only for a draft to someone there and said nothing of research, which is `then` as described below. It drafts nothing and starts nothing: for a company with nothing to draft from yet the card then offers research and drafts as one button, and the rep is shown the review of the draft when it is ready.';
// A company asked for by name, with no domain, in a thread that has no account. One text for every way
// such a message arrives: a mention or a direct message (WITHOUT_DOMAIN in agent/channels/slack.ts) and
// a message that mentions nobody (WITHOUT_ACCOUNT below). The ways in used to carry rules of their own,
// and those forbade the search and the card this asks for.
//
// The agent searches with the one search it has (public_search), offers what the results show, and
// opens the card only for the company the rep picks. The rep's pick is usually a reply with no mention,
// so it comes back through this same text. The card is the offer a domain opens: research still starts
// only from its button.
export const FIND_COMPANY = [
  'If it asks you to research, look into or open one company and gives a name with no website domain, find out which company it means. Do not ask the rep for the domain first.',
  'Call public_search once, with the name and anything the rep said that tells the company apart, such as what it sells, its industry or where it is based.',
  'From the results, offer the companies the rep could mean: three at most, numbered, each on a line of its own with its name, its website domain and one fact from the results that tells it apart from the others. Then ask which one they mean. When the results show one company that fits, offer that one and ask whether it is the one.',
  'Every domain you offer is one the results show: the site of a result’s url when that page is the company’s own, or a domain a result’s title or excerpt gives as the company’s site. Never give a domain from memory and never make one from the name. A company whose own domain no result shows is offered without one, and you say that its domain did not come up.',
  'Offering opens no card: a company you found is not yet the one the rep means.',
  'When the rep answers with a correction or more detail, such as “no, the insurtech one”, call public_search again with it and offer again.',
  'When the rep picks a company you offered in this conversation, with “yes”, “the first one”, its name or its domain, call open_account_card with the domain you offered for it. When they answer with a website domain of their own, call it with that domain. When the one they pick has no domain from the results, ask for its domain.',
  DRAFTS_WITH_CARD,
  'The card is posted in this thread and is the whole answer: your turn ends when it is posted. It researches nothing. Research starts only when the rep presses the button on the card, so never say research has started.',
  'When a pick arrives and this conversation shows no companies you offered, say so in one sentence and ask for the company’s name or domain again.',
  'When public_search answers with searched false, say that you could not search just now and ask for the company’s website domain. When it ran and no result fits what the rep described, say that the search did not find the company, and ask for its domain or for something more that tells it apart. Never guess a domain.',
].join(' ');
// A draft asked for of a company the thread does not hold yet: “draft an email to someone at modal”. It
// is two requests in one, and the company has to come first. The agent used to answer the pick with the
// card and stop, so the rep had to ask for the draft a second time. One text for every way in, after
// FIND_COMPANY, which it amends: the pick carries the request, once, through the tool that opens the card.
// What then happens is the tool's to say (openCardFromTurn below), since only it knows whether the
// account has research to draft from.
export const CARRIED_DRAFT = [
  'A rep can also ask for outreach to someone at a company that this thread does not hold yet: an email, a LinkedIn note or message, or drafts. That asks for two things, the company and then the draft, and the company comes first. When they gave a name with no website domain, find which company they mean and offer it exactly as described above, and write nothing yet.',
  'When the rep then picks the company, the pick still carries that request, so never make them ask for the draft again. Call open_account_card with the domain and with `then` set to “draft”. It goes with the domain, and it goes only when the request that led to the pick, in this conversation, asked for a draft. The same holds when the message that asks for the draft gave the company’s website domain itself. A request to research, look into or open a company carries nothing, and `then` is left out. A request for research and drafts together is `outreach` and not `then`: give one of the two and never both.',
  'With `then` the tool’s result says what comes next. Do exactly that. For a company with saved research it tells you to go on in this same turn and write the draft as a request in that account’s thread is written: what is said here about holding no account then no longer applies to that draft. For a company with no research to draft from yet, the card itself tells the rep that the research comes first and offers research and the draft they asked for as one button, so the card is the whole answer and your turn ends there: add nothing to it. Only while research that someone else started is still running does the request wait under the card, as a button for the rep to press once it has finished, and your turn ends there too.',
  'The draft is written once. Never write it before the rep has picked, never write it again because a later message confirms the company again, and never promise to write it later yourself.',
  'A pick says which company and nothing else. It is never a request to send, save, reply or connect, and it approves nothing. A rep who asked for something to be sent to someone at a company they named gets the draft, handed to them as any draft in an account’s thread is. Showing them an email’s review sends nothing: only their own press on it does.',
].join(' ');
// What the tools are for where no account is held. One text for the same reason.
export const NO_ACCOUNT_LIMITS =
  'You hold no account here, so call no research tool and delegate to nobody. public_search is here only to find which company a rep means, and open_account_card only for a company whose domain the rep gave or that the rep picked from the ones you offered.';
// After UNMENTIONED, for a message whose thread has no account: one in the channel itself, or a reply in
// a thread nobody opened an account in.
export const WITHOUT_ACCOUNT = [
  'The thread this message is in has no account.',
  'If the message clearly asks you to research, look into or open one company and gives its website domain, call open_account_card with that domain. It posts the account’s card under the message, and the card is the whole answer: your turn ends when it is posted. It researches nothing. Research starts only when the rep presses the button on the card, so never say research has started.',
  FIND_COMPANY,
  CARRIED_DRAFT,
  'If it names more than one company, say that each needs a message of its own.',
  'Anything else that is clearly put to you, answer in a sentence or two of plain text.',
  NO_ACCOUNT_LIMITS,
  'A question about a competing tool or the agentic-tools market is one you can answer here, from the cognition-competition skill and competitive_reference. They are Cognition’s dated research and neither research nor a search: give the research’s date, and say nothing about which tools any company uses.',
].join(' ');

// ---------------------------------------------------------------- Opening a card from a turn
// The turn's own message, carried beside what Eve records of the Slack message that started it: the
// conversation, the thread and the author. The tool reads where to post from these and from nothing the
// model wrote. A mention or a direct message that reaches the agent with no account carries it too
// (agent/channels/slack.ts), so the card a rep's pick opens is on record under the message that picked.
export const MESSAGE_TS = 'message_ts';
type Attributes = Readonly<Record<string, string | readonly string[]>>;
export const heardAuth = <Auth extends { readonly attributes: Attributes }>(auth: Auth, messageTs: string): Auth => ({ ...auth, attributes: { ...auth.attributes, [MESSAGE_TS]: messageTs } });

export type TurnAuth = { readonly authenticator?: string; readonly attributes?: Readonly<Record<string, unknown>> } | null | undefined;
// `opened` says the card was posted for this call. With no draft carried beyond the card it ends the
// turn: the card is the answer, and otherwise `note` tells the agent what to say. `draft` is there only
// when a request for one is answered by more than the card, and says what became of it:
//   now      the account has research to draft from. The turn goes on and writes it, as `note` says
//   waiting  a run someone else started is still filling the record, so the card has no button to offer.
//            The request is under the card as a button, and the turn ends
//   told     the same, and the request could not be kept. The turn goes on to say so in a sentence
// A draft asked for of a company with nothing to draft from and no run at work has no `draft` here: the
// card offers research and that draft as one button, and is the whole answer.
export type CardFromTurn = { opened: boolean; draft?: 'now' | 'waiting' | 'told'; note: string };
// Whether the turn ends on this result, for the tool (agent/tools/open_account_card.ts).
export const cardEndsTurn = (output: CardFromTurn) => (output.draft ? output.draft === 'waiting' : output.opened);

// A rep can ask for a draft in two ways before a thread has its account, and each ask is answered one
// way, so a draft is never offered twice or written twice, and never in a second message:
//
//   “draft an email to someone at modal”   a draft, of a company named on the way. The agent carries it
//       with `then`. Where the account has research it is written in this turn. Where there is nothing
//       to draft from, the card says the research comes first and offers research and that draft as one
//       button (`research-first`): one message, one press, and the review follows the run.
//   “research Acme and draft outreach”     research and drafts, together. Where there is nothing to draft
//       from yet the card offers both as one button, the rep's press starts the one run that does both,
//       and they are shown the review when it has closed (lib/slack-account.ts and lib/slack-review.ts).
//       Nothing waits under the card and nothing is written in this turn, whatever else the tool was handed.
//
// Which it is comes from the rep's own words about research and drafts in this thread, where they are on
// record (standingAsk in lib/slack-account.ts), and otherwise from the agent's word, `then` and
// `options.drafts`. “Research only”, said since, takes back a draft of either kind. An account that
// already has research needs none to draft from: there a draft asked for either way is written now, from
// the saved record, and the card offers what it always offered. And while a run someone else started is
// still filling the record, the card has no button to offer, so the draft waits for it as “Write the
// draft” (carryDraft below). That is the one case left with a message under the card.
//
// The rep's words can say a draft alone too (`draft`). Without the agent's `then` they decide only what
// costs nothing: of a company with nothing to draft from, the card offers research and the draft as one
// button. They never start a draft in this turn by themselves: that takes the agent's word.
type Carry = { carried: 'both' | 'research-first' | 'draft' | 'none'; now: boolean };
export function carryFor(account: Account | null, said: Ask | null, then: 'draft' | undefined, agentSaysBoth: boolean): Carry {
  if (said === 'research') return { carried: 'none', now: false };
  const both = said === 'drafts' || (!said && agentSaysBoth);
  // A draft is carried on the agent's word, or on the rep's own words for research and drafts together.
  const wanted = both || then === 'draft' || agentSaysBoth;
  const first = researchFirst(account);
  if (!wanted) return { carried: said === 'draft' && first ? 'research-first' : 'none', now: false };
  if (draftable(account)) return { carried: 'draft', now: true };
  return { carried: !first ? 'draft' : both ? 'both' : 'research-first', now: false };
}
export async function openCardFromTurn(slack: SlackCall, auth: TurnAuth, domain: string, follow: (key: string, follower: string) => Promise<unknown>, then?: 'draft', options: { drafts?: boolean } = {}): Promise<CardFromTurn> {
  const attributes: Readonly<Record<string, unknown>> = auth?.authenticator === 'slack-webhook' ? (auth.attributes ?? {}) : {};
  const named = (name: string) => (typeof attributes[name] === 'string' && attributes[name] ? (attributes[name] as string) : undefined);
  const channelId = named('channel_id');
  const threadTs = named('thread_ts');
  if (!channelId || !threadTs) return { opened: false, note: 'This turn did not come from a message in a Slack thread, so there is nowhere to post a card. Nothing was posted.' };
  if (!channelAllowed(channelId)) return { opened: false, note: 'This server does not answer in that conversation. Nothing was posted, and there is nothing to say there.' };
  const another = (held: string | undefined) =>
    held === domain
      ? `This thread already shows the card for ${domain}. Nothing was posted. Answer from the saved record if the rep asked something, and otherwise point to the card.`
      : `This thread already belongs to ${held ?? 'another account'}, and a thread holds one account. Nothing was posted. Tell the rep to name ${domain} in a message of its own in the channel.`;
  const messageTs = named(MESSAGE_TS) ?? threadTs;
  // The card is in the thread by the time this is asked, so a record that cannot be read is said as that
  // and never as a card Slack did not take.
  const carried = (opened: boolean) =>
    carryDraft(slack, { channelId, threadTs, userId: named('user_id') }, domain, opened).catch((error): CardFromTurn => {
      console.error(`The draft asked for ${domain} could not be taken up: ${String((error as Error)?.message ?? error).slice(0, 300)}`);
      return { opened, draft: 'told', note: `The card for ${domain} is in this thread. The draft the rep asked for could not be taken up just now, and nothing holds it for later. Tell the rep in one sentence to ask for it in this thread. Draft nothing now.` };
    });
  const bound = await threadAccount(channelId, threadTs);
  // A request is carried by the one message that opened the card, and by no later one. A step of that
  // message's turn that runs twice finds its own card and ends where the first run did, by what the card
  // was opened with: on the card, where it offers research and drafts as one button, and with the draft
  // it carried otherwise. It never adds a message under a card that was the whole answer. Any other
  // message in a thread that has its account is a message in that account's thread, and carries nothing.
  if (bound) {
    const own = bound.domain === domain && bound.mentionTs === messageTs;
    if (own && bound.carried === 'both') return { opened: true, note: BOTH(domain) };
    if (own && bound.carried === 'research-first') return { opened: true, note: RESEARCH_FIRST(domain) };
    return own && bound.carried === 'draft' ? carried(false) : { opened: false, note: another(bound.domain) };
  }
  try {
    // What the rep asked for, settled once, before the card is drawn: the card then offers research and
    // drafts as one button only where that is how this ask is answered.
    const said = await standingAsk({ channelId, threadTs }, named('user_id')).then((ask) => ask?.wants ?? null, () => null);
    const carry = carryFor(await readAccount(domain).catch(() => null), said, then, options.drafts === true);
    const opened = await openAccount(slack, { channelId, threadTs, teamId: named('team_id'), mentionTs: messageTs, userId: named('user_id'), carried: carry.carried }, domain);
    // The same message, taken twice: its card is already there, and what it carried is the first one's.
    if (!opened.posted) return opened.reason === 'duplicate' ? { opened: true, note: `The card for ${domain} was already posted for this message.` } : { opened: false, note: another(opened.thread?.domain) };
    // A run someone else started is filling the record, so the card is kept current, as after a mention.
    if (opened.follow) await follow(opened.thread.key, opened.follow).catch((error) => console.error(`The Slack card for ${domain} is not being followed: ${String((error as Error)?.message ?? error).slice(0, 300)}`));
    if (carry.carried === 'draft') return carried(true);
    return { opened: true, note: carry.carried === 'both' ? BOTH(domain) : carry.carried === 'research-first' ? RESEARCH_FIRST(domain) : `The card for ${domain} is posted under the message. It is the whole answer.` };
  } catch (error) {
    console.error(String((error as Error)?.message ?? error).slice(0, 300));
    return { opened: false, note: `Slack did not take the account card for ${domain}. Tell the rep so in one sentence and give the account page: ${accountUrl(domain)}` };
  }
}

// ---------------------------------------------------------------- A draft carried through the pick
// Whether an account can be drafted from today is asked where a card is opened too, so the test is kept
// with the card (draftable in lib/slack-account.ts): research has identified the company, and no first
// run is still filling the record.
const atWork = (account: Account) => account.run.status === 'running' || account.run.status === 'queued';
export { draftable };

// What the agent is told when the pick carried a draft and the account can be drafted from. The turn is
// the one the rep's own message started, so everything that follows a draft in an account's thread
// follows this one too. Authored text: the domain is the one the card was posted for.
const DRAFT_NOW = (domain: string) =>
  [
    `The card for ${domain} is in this thread, and the thread is now that account’s. The rep’s pick also carries the request they made before it, so go on now, in this turn, and write the draft they asked for. Handle it as “In a Slack thread” in your instructions describes for a request to write an email or a LinkedIn note in an account’s thread.`,
    `What your guidance said about holding no account no longer applies to this draft: call review_account for ${domain}, then delegate to outreach for ${domain} with the person the rep named, if they named one, and their direction in their own words.`,
    `An email outreach returns is handed to the rep as its review and not as text: call review_outreach for ${domain} with channel email, the key of the person it is to, and as draft the version id that outreach’s answer opens with. The review sends nothing. It shows that rep alone that exact version, with the controls to edit it, save it to their Gmail drafts or send it, and it is your whole answer, so they do not have to ask again. A LinkedIn note or a LinkedIn message they asked for is handed over the same way and not as text: channel linkedin, kind note or kind message as they asked, the person’s key and the same version id. Set more only when you still owe them what the review does not show: a second review they asked for in the same request, or a sentence outreach said they must be told. Never give the version id to anyone but that tool. When the tool answers that no review was shown and tells you to give the email or the LinkedIn text in your reply, do that. A LinkedIn comment asked for by itself is given in your reply in this thread.`,
    'Write it once. This is the one time the request is carried, so do not ask the rep to repeat it and do not offer to write it later.',
    'The pick said which company and nothing more. It is not a request to send, save, reply or connect and it approves nothing: everything about sending is as for any other draft in an account’s thread.',
    'Say nothing about the card.',
  ].join(' ');
// What the agent is told where the rep asked for research and drafts together and the card offers both
// as one button. The card is the whole answer, and the turn ends on it.
const BOTH = (domain: string) =>
  `The card for ${domain} is posted under the message, and it is the whole answer. The rep asked for research and drafts together, so the card offers both as one button, and nothing is researched or written until they press it. When that research has finished they are shown the review of the draft, where only they see it, without asking again. Write no draft now, offer none for later, and say nothing about the card.`;
// What the agent is told where the rep asked for a draft, with nothing said of research, of a company
// with nothing to draft from. The card says that and offers research and the draft as one button, so it
// is the whole answer, and the turn ends on it. Nothing is posted under it.
const RESEARCH_FIRST = (domain: string) =>
  `The card for ${domain} is posted under the message, and it is the whole answer. ${domain} has no research to draft from yet, so the draft the rep asked for was not written: the card tells them the research comes first and offers research and that draft as one button, and nothing is researched or written until they press it. When that research has finished, the rep who pressed is shown the review of the draft, where only they see it, without asking again. Write no draft now, offer none for later, and say nothing about the card.`;
// The one case left with a message under the card: a run someone else started is still filling the
// record, so the card has no button to offer.
const DRAFT_WAITS = (domain: string) =>
  `The card for ${domain} is in this thread. ${domain} has no finished research to draft from, so the draft the rep asked for was not written. A message under the card offers it to them as a button, to press once the card shows that research has finished. That message and the card are the whole answer. Write nothing now, and do not write that draft later unless the rep presses the button or asks again.`;
const DRAFT_TOLD = (domain: string) =>
  `The card for ${domain} is in this thread. ${domain} has no finished research to draft from, so the draft the rep asked for was not written, and nothing holds it for later. Tell the rep in one sentence that a draft is written from research, and to ask for it in this thread once the card shows that research has finished. Draft nothing now.`;

// The button under the card. Its press arrives at the Slack channel's `onInteraction` as a signed click.
// It is not one of a review's controls (lib/slack-outreach.ts) and can send nothing.
export const DRAFT_ACTION = 'account_draft';
const section = (text: string): Block => ({ type: 'section', text: { type: 'mrkdwn', text } });
const mention = (userId?: string) => {
  const id = userId?.replace(/[^A-Z0-9]/gi, '');
  return id ? `<@${id}>` : '';
};
// The request, kept where the rep will find it: who asked, what it waits for, and the one control.
export function draftOffer(domain: string, userId?: string): SlackMessage {
  const by = mention(userId);
  return {
    text: `A draft for ${domain} is written once research has finished.`,
    blocks: [
      section(`${by ? `The draft ${by} asked for` : 'The draft that was asked for'} is written from research on *${domain}*. When the card above shows that research has finished, press *Write the draft*.`),
      { type: 'actions', block_id: 'account_draft', elements: [{ type: 'button', action_id: DRAFT_ACTION, value: domain, text: { type: 'plain_text', text: 'Write the draft', emoji: true } }] },
    ],
  };
}
// The same message once the request has been taken. It keeps no control, so it is pressed once.
export function draftTaken(domain: string, userId?: string, written = false): SlackMessage {
  const by = mention(userId);
  const text = written ? `A draft for ${domain} has been written since this was asked. Ask in this thread for another.` : `Draft for ${domain} asked for${by ? ' by ' + by : ''}.`;
  return { text, blocks: [section(text.replace(domain, `*${domain}*`))] };
}

async function carryDraft(slack: SlackCall, place: { channelId: string; threadTs: string; userId?: string }, domain: string, opened: boolean): Promise<CardFromTurn> {
  if (draftable(await readAccount(domain))) return { opened, draft: 'now', note: DRAFT_NOW(domain) };
  const key = threadKey(place.channelId, place.threadTs);
  // Already under the card, from an earlier call for this thread: one offer, however often it is asked.
  if ((await readThread(key))?.pending) return { opened, draft: 'waiting', note: DRAFT_WAITS(domain) };
  const offer = draftOffer(domain, place.userId);
  const sent = await slack('chat.postMessage', { channel: place.channelId, thread_ts: place.threadTs, text: offer.text, blocks: offer.blocks, unfurl_links: false, unfurl_media: false }).catch((error) => ({ ok: false, error: String((error as Error)?.message ?? error), ts: undefined }));
  const ts = sent.ok && typeof sent.ts === 'string' ? sent.ts : '';
  if (ts && (await holdDraft(key, { ts, ...(place.userId ? { by: place.userId } : {}), at: now() }))) return { opened, draft: 'waiting', note: DRAFT_WAITS(domain) };
  if (!ts) console.error(`The draft asked for ${domain} could not be offered in the thread: ${String(sent.error ?? 'no message ts returned').slice(0, 200)}`);
  return { opened, draft: 'told', note: DRAFT_TOLD(domain) };
}

// A press on “Write the draft”. It takes the request once and says what the channel is to do with it:
//   resume     the request is taken and the account can be drafted from. The channel starts the turn that
//              writes it, as the rep who pressed (agent/channels/slack.ts). `asked` names this one
//              request, so one press delivered twice is one message to the agent
//   not_ready  nothing to draft from yet. Nothing was taken, and `why` is said to the rep who pressed
//   written    the request was taken, and a draft has been saved for the account since it was made, by a
//              later message in the thread or from the account page. Nothing is written a second time
//   stale      the message is not the one this thread keeps the request under, or it was already taken.
//              Nothing happens: the first press has said how it ended. Only where the thread no longer
//              holds the account, as after “Not now” on the card, is there a `why` for the rep who pressed
// It reads the records and redraws its own message. It starts no research and sends nothing.
export type DraftPress = { kind: 'resume'; domain: string; asked: string } | { kind: 'not_ready'; why: string } | { kind: 'written' } | { kind: 'stale'; why?: string };
export async function pressDraft(slack: SlackCall, place: { channelId: string; threadTs: string; messageTs: string; userId?: string }, domain: string): Promise<DraftPress> {
  const key = threadKey(place.channelId, place.threadTs);
  const thread = await readThread(key);
  if (!thread || thread.domain !== domain || thread.state === 'dismissed') return { kind: 'stale', why: `This thread no longer holds \`${domain}\`, so that draft is not waiting. Name the company again to ask for it.` };
  if (thread.pending?.ts !== place.messageTs) return { kind: 'stale' };
  const account = await readAccount(domain);
  if (!draftable(account))
    return {
      kind: 'not_ready',
      why: account && atWork(account) ? `Research on \`${domain}\` has not finished, so there is nothing to draft from yet. Press “Write the draft” again when the card shows that it has.` : `\`${domain}\` has no research to draft from. Press “Research” on the card first, then “Write the draft” when it has finished.`,
    };
  const taken = await takeDraft(key, place.messageTs);
  if (!taken) return { kind: 'stale' };
  // A draft saved since the request was made answers it already. One that cannot be read is not a reason
  // to lose the request, so the draft is then written.
  const written = await outreachReadback(domain).then((saved) => saved.drafts.some((draft) => draft.at > taken.at)).catch(() => false);
  const shown = draftTaken(domain, place.userId, written);
  const redrawn = await slack('chat.update', { channel: place.channelId, ts: place.messageTs, text: shown.text, blocks: shown.blocks }).catch((error) => ({ ok: false, error: String((error as Error)?.message ?? error) }));
  if (!redrawn.ok) console.error(`The draft request for ${domain} was taken, and its message could not be redrawn: ${String(redrawn.error ?? 'unknown').slice(0, 200)}`);
  return written ? { kind: 'written' } : { kind: 'resume', domain, asked: `${key}:${taken.ts}` };
}
// What the agent is told with the turn a press starts, before the guidance every message in an account's
// thread carries. Authored text: the domain is the one the thread's card was posted for.
export const PRESSED_DRAFT = (domain: string) =>
  [
    `The rep pressed “Write the draft” in this Slack thread, under the card for ${domain}. The press is that rep’s own request, made now, for the draft this conversation shows was asked for before the thread had its account: an email, a LinkedIn note or both, to the person and with the direction given then, and to the account’s first contact when nobody was named.`,
    `Research on ${domain} has finished since. Write that draft once, as a request to write in this account’s thread is written. An email outreach returns is handed to the rep as its review and not as text: call review_outreach for ${domain} with channel email, the key of the person it is to, and as draft the version id that outreach’s answer opens with, as the guidance that follows describes. A LinkedIn note or a LinkedIn message they asked for is handed over the same way, with channel linkedin and kind note or kind message as they asked. A LinkedIn comment asked for by itself is given in your reply here.`,
    'The press asks for the draft and nothing else. It is not a request to send, save, reply or connect and it approves nothing: everything about sending is as for any other draft in an account’s thread.',
  ].join(' ');
