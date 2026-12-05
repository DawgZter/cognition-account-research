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
//
// A server with no model cannot judge who a message is for, so there it hears nothing
// (agent/channels/slack.ts).
//
// The text here is authored and holds nothing a person wrote. A message's own words reach the model only
// as the message.
import { channelAllowed, openAccount, threadAccount, type SlackCall, type Thread } from './slack-account.ts';
import { accountUrl } from './slack-report.ts';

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
// The rep asked for outreach drafts along with the research. One text for every way a card is opened from
// a turn, because the ask is often made before the company is settled: “research Acme and draft outreach”,
// then the agent's question, then “the first one”. The pick carries none of it, so the agent hands the ask
// to the card with the domain. It starts nothing. The card then offers one button for both, beside the one
// for research alone, and what a rep presses is what runs (confirmResearch in lib/slack-account.ts).
export const DRAFTS_WITH_CARD =
  'Give open_account_card `outreach: true` when the rep asked for outreach drafts, an email or a LinkedIn note along with the research, in this message or in an earlier one of this conversation, such as “research Acme and draft outreach” said before you asked which company they meant. The ask holds through your question and their pick, so never ask for it again. Leave `outreach` out when they asked for research alone, and pass nothing else. It drafts nothing and starts nothing: the card then offers research and drafts as one button, and the rep is shown the review of the draft when it is ready.';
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
// What the tools are for where no account is held. One text for the same reason.
export const NO_ACCOUNT_LIMITS =
  'You hold no account here, so call no research tool and delegate to nobody. public_search is here only to find which company a rep means, and open_account_card only for a company whose domain the rep gave or that the rep picked from the ones you offered.';
// After UNMENTIONED, for a message whose thread has no account: one in the channel itself, or a reply in
// a thread nobody opened an account in.
export const WITHOUT_ACCOUNT = [
  'The thread this message is in has no account.',
  'If the message clearly asks you to research, look into or open one company and gives its website domain, call open_account_card with that domain. It posts the account’s card under the message, and the card is the whole answer: your turn ends when it is posted. It researches nothing. Research starts only when the rep presses the button on the card, so never say research has started.',
  FIND_COMPANY,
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
// `opened` ends the turn: the card is the answer. Otherwise `note` tells the agent what to say.
export type CardFromTurn = { opened: boolean; note: string };
// `options.drafts` is the agent's word that the rep asked for outreach drafts with the research. It
// decides which buttons the card offers, and nothing else, and only where the rep's own words say nothing:
// what the rep whose message this turn is for said about drafts in this thread is on record, and the
// card reads that first (openAccount in lib/slack-account.ts).
export async function openCardFromTurn(slack: SlackCall, auth: TurnAuth, domain: string, follow: (key: string, follower: string) => Promise<unknown>, options: { drafts?: boolean } = {}): Promise<CardFromTurn> {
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
  const bound = await threadAccount(channelId, threadTs);
  if (bound) return { opened: false, note: another(bound.domain) };
  try {
    const opened = await openAccount(slack, { channelId, threadTs, teamId: named('team_id'), mentionTs: named(MESSAGE_TS) ?? threadTs, userId: named('user_id'), drafts: options.drafts === true }, domain);
    // The same message, taken twice: its card is already there.
    if (!opened.posted) return opened.reason === 'duplicate' ? { opened: true, note: `The card for ${domain} was already posted for this message.` } : { opened: false, note: another(opened.thread?.domain) };
    // A run someone else started is filling the record, so the card is kept current, as after a mention.
    if (opened.follow) await follow(opened.thread.key, opened.follow).catch((error) => console.error(`The Slack card for ${domain} is not being followed: ${String((error as Error)?.message ?? error).slice(0, 300)}`));
    return { opened: true, note: `The card for ${domain} is posted under the message. It is the whole answer.` };
  } catch (error) {
    console.error(String((error as Error)?.message ?? error).slice(0, 300));
    return { opened: false, note: `Slack did not take the account card for ${domain}. Tell the rep so in one sentence and give the account page: ${accountUrl(domain)}` };
  }
}
